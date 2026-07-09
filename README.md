# 瑞幸咖啡远程 MCP 代理（Cloudflare Worker）

一个部署在 Cloudflare Worker 上的远程 MCP 服务器代理。用户通过
`https://<你的域名>/?apikeys=<密钥>` 访问，Worker 会把 `apikeys` 参数转换为
`Authorization: Bearer <密钥>` 请求头，并将 MCP 请求原样转发到瑞幸官方 MCP 服务：

```
https://gwmcp.lkcoffee.com/order/user/mcp
```

这样即使 MCP 客户端不支持自定义请求头，也可以只用一个 URL 完成接入。

## 部署

```bash
npm install
npx wrangler login
npm run deploy
```

部署完成后会得到一个 `https://lkcoffee-mcp-proxy.<你的子域>.workers.dev` 地址，
也可以在 `wrangler.toml` 中绑定自定义域名。

## 客户端配置

原始配置（需要客户端支持自定义 headers）：

```json
{
  "mcpServers": {
    "my-coffee": {
      "type": "streamablehttp",
      "url": "https://gwmcp.lkcoffee.com/order/user/mcp",
      "headers": {
        "Authorization": "Bearer <登录后复制Token替换>"
      }
    }
  }
}
```

使用本代理后，只需一个 URL：

```json
{
  "mcpServers": {
    "my-coffee": {
      "type": "streamablehttp",
      "url": "https://<你的Worker域名>/?apikeys=<登录后复制Token替换>"
    }
  }
}
```

## 特性

- 支持 MCP Streamable HTTP 协议：`POST`（JSON-RPC 请求）、`GET`（SSE 流）、`DELETE`（关闭会话）
- 透传 `Mcp-Session-Id`、`Mcp-Protocol-Version`、`Last-Event-ID` 等协议头
- 流式回传响应体，SSE 不缓冲
- 密钥参数兼容 `?apikeys=`、`?apikey=`、`?key=`；也可直接传 `Authorization` 头
- 带 CORS 支持，可供浏览器端 MCP 客户端使用
- 缺少密钥时返回 401 及中文提示

## 本地调试

```bash
npm run dev
# 然后访问 http://localhost:8787/?apikeys=<Token>
```

## 安全提示

密钥出现在 URL 中，可能被日志、浏览器历史等记录。请仅将带密钥的 URL
用于你信任的 MCP 客户端，泄露后请及时到瑞幸重新登录刷新 Token。
