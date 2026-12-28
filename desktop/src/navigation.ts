export function isAppFrame(appUrl: string, url: string | undefined, main: boolean) {
  if (!url?.startsWith(appUrl)) return false;
  return main || url.split(/[?#]/)[0] === `${appUrl}public/element-call/index.html`;
}

export function isWebURL(url: URL) {
  return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
}

export function navigation(url: string, appUrl: string, current: string) {
  const target = URL.parse(url);
  if (!target) return 'deny';
  if (target.href.startsWith(appUrl)) return 'internal';
  if (target.protocol === 'mailto:' && target.pathname) return 'external';
  if (!isWebURL(target)) return 'deny';

  if (/\/auth\/m\.login\.sso\/fallback\/web$/.test(target.pathname)) {
    return target.searchParams.get('session') ? 'verify' : 'deny';
  }

  if (/\/_matrix\/client\/v3\/login\/sso\/redirect(?:\/[^/]+)?$/.test(target.pathname)) {
    const callback = target.searchParams.get('redirectUrl');
    if (!callback?.startsWith(appUrl) || !current.startsWith(appUrl)) return 'deny';
    const route = current.split('?')[0].replace(/\/$/, '');
    if (!/\/(login|register)\/[^/]+$/.test(route)) return 'deny';
    const expected = route.replace(/\/register\/([^/]+)$/, '/login/$1');
    return callback.replace(/\/$/, '') === expected ? { callback } : 'deny';
  }

  return 'external';
}

export function isLoginCallback(url: string, callback: string) {
  const target = URL.parse(url);
  if (!target) return false;
  const tokens = target.searchParams.getAll('loginToken');
  target.searchParams.delete('loginToken');
  return tokens.length === 1 && !!tokens[0] && target.href === callback;
}
