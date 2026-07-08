import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { getTranscript } from './youtube.js';

const server = new McpServer({ name: 'youtube-transcript', version: '0.1.0' });

server.tool(
  'get_transcript',
  'Extrai a transcrição de um vídeo do YouTube a partir da URL (ou ID do vídeo).',
  {
    url: z
      .string()
      .describe('URL do vídeo do YouTube (watch, youtu.be, shorts, embed) ou o ID do vídeo diretamente'),
    language: z
      .string()
      .optional()
      .describe(
        'Nome de exibição (ex: "Portuguese", "English (auto-generated)") ou código ISO (ex: "pt", "en") do idioma desejado. Se omitido, usa o idioma padrão do vídeo.'
      ),
  },
  async ({ url, language }) => {
    try {
      const result = await getTranscript(url, language);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    } catch (e) {
      return {
        content: [{ type: 'text' as const, text: e instanceof Error ? e.message : String(e) }],
        isError: true,
      };
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
