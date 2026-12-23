import { McpServer } from "@modelcontextprotocol/server";
import {
  serveStdio,
  StdioServerTransport,
} from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { version } from "../system.mjs";
import { summary, views } from "./summary.mjs";
import { guide, topics } from "./guide.mjs";
import { inspect } from "./inspect.mjs";

const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
function response(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function server(scope) {
  const instance = new McpServer(
    { name: "blood-anything", version },
    { capabilities: { tools: {} } },
  );
  function tool(name, description, shape, query) {
    instance.registerTool(
      name,
      { description, inputSchema: z.strictObject(shape), annotations },
      async (args) => {
        try {
          return response(await query(scope(), args));
        } catch {
          // Parser errors and workspace diagnostics can contain source and local paths.
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "Inventory unavailable. Refresh the summary or check the configured directories locally.",
              },
            ],
          };
        }
      },
    );
  }
  tool(
    "blood_summary",
    "List relative source locations and conversion stages. No project code runs.",
    {
      view: z.enum(views).optional(),
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
    ({ root, workspaces }, flags) => summary([root], { ...flags, workspaces }),
  );
  tool(
    "blood_inspect",
    "Inspect a candidate ID from the current project summary.",
    {
      id: z.string().regex(/^[0-9a-f]{24}$/),
    },
    ({ root, workspaces }, { id }) => inspect([root, id], { workspaces }),
  );
  tool(
    "blood_guide",
    "Read a section of the installed Blood conversion skill. The default topic is workflow.",
    { topic: z.enum(topics).optional() },
    (_, { topic }) => guide([topic]),
  );
  return instance;
}

export function serve(scope) {
  return serveStdio(() => server(scope), {
    transport: new StdioServerTransport(process.stdin, process.stdout, {
      maxBufferSize: 65536,
    }),
  });
}
