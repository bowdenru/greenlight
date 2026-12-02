// MCP clients (like Claude) look here first to see if the server needs OAuth sign-in.
// Greenlight's MCP server uses its own password in the URL instead, so: not found, no OAuth.
export function GET() {
  return new Response('No OAuth: this MCP server uses its own password.', { status: 404 });
}
