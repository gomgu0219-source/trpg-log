// GitHub REST API 클라이언트 (Git Data API 로 여러 파일을 한 커밋에 저장).
import { utf8ToBase64 } from './crypto.js';

const API = 'https://api.github.com';

export class GitHubClient {
  constructor({ owner, repo, branch = 'main', token, fetchImpl, retryDelayMs = 1500 }) {
    this.retryDelayMs = retryDelayMs;
    this.owner = owner;
    this.repo = repo;
    this.branch = branch;
    this.token = token;
    this.fetch = fetchImpl || ((...a) => fetch(...a));
  }

  async req(method, path, body, accept = 'application/vnd.github+json') {
    const res = await this.fetch(`${API}${path}`, {
      method,
      cache: 'no-store', // 브라우저가 예전 브랜치 정보를 재사용하면 저장이 422로 실패함
      headers: {
        Accept: accept,
        Authorization: `Bearer ${this.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res;
  }

  async json(method, path, body) {
    const res = await this.req(method, path, body);
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(`GitHub ${method} ${path} 실패 (${res.status}) ${msg.slice(0, 200)}`);
    }
    return res.json();
  }

  get base() {
    return `/repos/${this.owner}/${this.repo}`;
  }

  // 'ok' = 쓰기 가능, 'denied' = 토큰이 틀렸거나 권한 없음, 'offline' = 연결 문제(토큰은 그대로 둠)
  async checkAccess() {
    let res;
    try {
      res = await this.req('GET', this.base);
    } catch {
      return 'offline';
    }
    if (res.status === 401 || res.status === 403 || res.status === 404) return 'denied';
    if (!res.ok) return 'offline';
    const data = await res.json().catch(() => null);
    return data && data.permissions && data.permissions.push ? 'ok' : 'denied';
  }

  async verify() {
    try {
      const res = await this.req('GET', this.base);
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data.permissions && data.permissions.push);
    } catch {
      return false;
    }
  }

  async getText(path) {
    const enc = path.split('/').map(encodeURIComponent).join('/');
    const res = await this.req(
      'GET', `${this.base}/contents/${enc}?ref=${encodeURIComponent(this.branch)}`,
      undefined, 'application/vnd.github.raw+json',
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub 파일 읽기 실패 (${res.status})`);
    return res.text();
  }

  // files: [{path, text} | {path, base64}], deletions: [path]
  // 다른 저장과 겹쳐서 브랜치가 앞서 나가 있으면(422) 최신 상태 위에 다시 커밋한다.
  async commit({ files = [], deletions = [], message }) {
    const entries = [];
    for (const f of files) {
      const content = f.base64 !== undefined ? f.base64 : utf8ToBase64(f.text);
      const blob = await this.json('POST', `${this.base}/git/blobs`, { content, encoding: 'base64' });
      entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (const path of deletions) {
      entries.push({ path, mode: '100644', type: 'blob', sha: null });
    }
    for (let attempt = 1; ; attempt++) {
      const ref = await this.json('GET', `${this.base}/git/ref/heads/${this.branch}`);
      const parent = ref.object.sha;
      const parentCommit = await this.json('GET', `${this.base}/git/commits/${parent}`);
      const newTree = await this.json('POST', `${this.base}/git/trees`, {
        base_tree: parentCommit.tree.sha, tree: entries,
      });
      const newCommit = await this.json('POST', `${this.base}/git/commits`, {
        message, tree: newTree.sha, parents: [parent],
      });
      const res = await this.req('PATCH', `${this.base}/git/refs/heads/${this.branch}`, { sha: newCommit.sha });
      if (res.ok) return newCommit.sha;
      if (res.status !== 422 || attempt >= 4) {
        const msg = await res.text().catch(() => '');
        throw new Error(`GitHub 저장 실패 (${res.status}) ${msg.slice(0, 200)}`);
      }
      await new Promise((r) => setTimeout(r, this.retryDelayMs * attempt));
    }
  }
}
