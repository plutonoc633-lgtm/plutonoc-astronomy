export const GITHUB_REPOSITORY = 'plutonoc-astronomy';
export const GITHUB_OWNER = 'plutonoc633-lgtm';
const origin = 'https://api.github.com';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

export async function githubAppRequest(app, path, options = {}, fetcher = globalThis.fetch.bind(globalThis)) {
  const now = Math.floor(Date.now() / 1000);
  const content = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss: app.clientId, iat: now - 60, exp: now + 480 });
  let signature;
  try {
    const pem = app.privateKey.match(/-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/)?.[1];
    if (!pem) throw new Error('Expected PKCS#8');
    const key = await crypto.subtle.importKey('pkcs8', Buffer.from(pem.replace(/\s/g, ''), 'base64'),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    signature = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, Buffer.from(content))).toString('base64url');
  } catch {
    throw Object.assign(new Error('GitHub 应用密钥签名失败'), { previewStage: 'github-key-signing' });
  }
  const response = await fetcher(origin + path, {
    ...options, redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: 'Bearer ' + content + '.' + signature,
      'User-Agent': 'PlutonoC Studio',
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  }).catch(error => {
    const stage = error?.name === 'TimeoutError' ? 'github-app-timeout' : 'github-app-fetch';
    throw Object.assign(new Error('GitHub 应用接口连接失败'), { previewStage: stage });
  });
  if (!response.ok) throw Object.assign(new Error('GitHub 应用授权校验失败'), { previewStage: 'github-app-http-' + response.status });
  return response.json();
}

export async function publisherToken(env) {
  if (!env.GITHUB_APP_CONFIG) return '';
  let app;
  try { app = JSON.parse(env.GITHUB_APP_CONFIG); } catch {
    throw Object.assign(new Error('GitHub 应用配置无效'), { previewStage: 'github-app-config' });
  }
  if (!/^\d+$/.test(String(app.installationId))) {
    throw Object.assign(new Error('GitHub 应用安装编号无效'), { previewStage: 'github-app-installation' });
  }
  const grant = await githubAppRequest(app, '/app/installations/' + app.installationId + '/access_tokens', {
    method: 'POST',
    body: JSON.stringify({ repositories: [GITHUB_REPOSITORY], permissions: { contents: 'write' } })
  });
  if (!grant.token || grant.permissions?.contents !== 'write'
      || !grant.repositories?.some(repo => repo.full_name.toLowerCase() === (GITHUB_OWNER + '/' + GITHUB_REPOSITORY).toLowerCase())
      || grant.repositories.length !== 1) throw Object.assign(new Error('GitHub 仓库授权范围不符'), { previewStage: 'github-app-scope' });
  return grant.token;
}
