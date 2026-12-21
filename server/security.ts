import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { timingSafeEqual } from 'node:crypto';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';

export interface NetworkPolicy {
  allowPrivate: boolean;
  allowedHosts: string[];
}
export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address.replace(/^\[|\]$/g, '')).range() === 'unicast';
  } catch {
    return false;
  }
}
export function normalizeBaseUrl(input: string, policy: NetworkPolicy): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error('请输入完整的 HTTP 或 HTTPS API 地址。');
  }
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error('API 地址只能包含 HTTP(S) 协议、主机与路径，不能包含凭据或查询参数。');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (policy.allowedHosts.length && !policy.allowedHosts.includes(hostname))
    throw new Error('该 API 主机不在服务器允许列表中。');
  if (
    !policy.allowPrivate &&
    (hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      (isIP(hostname) && !isPublicAddress(hostname)))
  ) {
    throw new Error('服务器未启用本地或私有网络 API 访问，请检查部署配置。');
  }
  let path = url.pathname.replace(/\/+$/, '').replace(/\/(models|chat\/completions)$/, '');
  if (!path) path = '/v1';
  return `${url.origin}${path}`;
}
export function createDispatcher(policy: NetworkPolicy): Agent {
  return new Agent({
    connections: 16,
    pipelining: 1,
    connectTimeout: 15000,
    connect: {
      lookup(hostname, options, callback) {
        lookup(hostname, { all: true, family: options.family }, (error, addresses) => {
          if (error) {
            callback(error, [], 4);
            return;
          }
          if (
            !addresses.length ||
            (!policy.allowPrivate && addresses.some((item) => !isPublicAddress(item.address)))
          ) {
            callback(new Error('API 域名解析到了不允许访问的网络地址。'), [], 4);
            return;
          }
          if (options.all) callback(null, addresses, 4);
          else callback(null, addresses[0].address, addresses[0].family);
        });
      },
    },
  });
}
export function equalSecret(actual: string, expected: string): boolean {
  const left = Buffer.from(actual),
    right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function redact(message: string, secret: string): string {
  return (secret ? message.split(secret).join('[REDACTED]') : message)
    .replace(/Bearer\s+[^\s"']+/gi, 'Bearer [REDACTED]')
    .slice(0, 700);
}
