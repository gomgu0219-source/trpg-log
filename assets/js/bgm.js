// 글마다 붙이는 BGM: 유튜브 링크, 오디오 파일 링크, 또는 올린 오디오 파일(data URI).
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const AUDIO_EXT = /\.(mp3|ogg|oga|wav|m4a|aac|flac|opus|webm)$/i;

export function parseBgmLink(input) {
  let url;
  try {
    url = new URL(String(input || '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v');
    const m = url.pathname.match(/^\/(shorts|embed|live)\/([^/]+)/);
    if (!id && m) id = m[2];
  }
  if (id && YT_ID.test(id)) return { type: 'youtube', id };
  if (AUDIO_EXT.test(url.pathname)) return { type: 'audio', src: url.href };
  return null;
}

export function youtubeEmbedUrl(id) {
  const q = new URLSearchParams({
    autoplay: '1', loop: '1', playlist: id, enablejsapi: '1', controls: '0', playsinline: '1',
  });
  return `https://www.youtube-nocookie.com/embed/${id}?${q}`;
}
