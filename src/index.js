/**
 * 瑞幸咖啡 MCP 远程代理 — Cloudflare Worker
 *
 * 用法：在 MCP 客户端中配置
 *   {
 *     "mcpServers": {
 *       "my-coffee": {
 *         "type": "streamablehttp",
 *         "url": "https://<你的Worker域名>/?apikeys=<登录后复制的Token>"
 *       }
 *     }
 *   }
 *
 * Worker 会把 apikeys 参数转换为 Authorization: Bearer 请求头，
 * 并将请求原样转发到上游 MCP 服务（支持 Streamable HTTP / SSE 流式响应）。
 */

const UPSTREAM_URL = 'https://gwmcp.lkcoffee.com/order/user/mcp';

// 需要透传到上游的请求头（MCP Streamable HTTP 协议相关）
const FORWARD_REQUEST_HEADERS = [
  'content-type',
  'accept',
  'accept-language',
  'mcp-session-id',
  'mcp-protocol-version',
  'last-event-id',
  'user-agent',
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
};

export default {
  async fetch(request) {
    // CORS 预检
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // 从 URL 提取密钥：支持 ?apikeys= / ?apikey= / ?key=，也兼容直接传 Authorization 头
    const apiKey =
      url.searchParams.get('apikeys') ||
      url.searchParams.get('apikey') ||
      url.searchParams.get('key');

    let authorization = request.headers.get('authorization');
    if (apiKey) {
      authorization = apiKey.startsWith('Bearer ') ? apiKey : `Bearer ${apiKey}`;
    }

    if (!authorization) {
      return jsonResponse(401, {
        error: 'missing_api_key',
        message:
          '缺少密钥。请通过 https://<域名>/?apikeys=<Token> 访问，Token 为登录瑞幸后复制的令牌。',
      });
    }

    if (!['GET', 'POST', 'DELETE'].includes(request.method)) {
      return jsonResponse(405, {
        error: 'method_not_allowed',
        message: '仅支持 GET / POST / DELETE（MCP Streamable HTTP）。',
      });
    }

    // 组装转发到上游的请求头
    const upstreamHeaders = new Headers();
    for (const name of FORWARD_REQUEST_HEADERS) {
      const value = request.headers.get(name);
      if (value) upstreamHeaders.set(name, value);
    }
    upstreamHeaders.set('Authorization', authorization);

    let upstreamResponse;
    try {
      upstreamResponse = await fetch(UPSTREAM_URL, {
        method: request.method,
        headers: upstreamHeaders,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      });
    } catch (err) {
      return jsonResponse(502, {
        error: 'upstream_unreachable',
        message: `无法连接上游 MCP 服务：${err.message}`,
      });
    }

    // 原样回传响应（流式，兼容 SSE），并附加 CORS 头
    const responseHeaders = new Headers(upstreamResponse.headers);
    for (const [key, value] of Object.entries(CORS_HEADERS)) {
      responseHeaders.set(key, value);
    }
    // 交给 Cloudflare 自行处理压缩与传输编码
    responseHeaders.delete('content-encoding');
    responseHeaders.delete('content-length');
    responseHeaders.delete('transfer-encoding');

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  },
};

function jsonResponse(status, data) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
    },
  });
}
