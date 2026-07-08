import { Innertube } from 'youtubei.js';

let innertubePromise: ReturnType<typeof Innertube.create> | undefined;

function getInnertube() {
  if (!innertubePromise) {
    innertubePromise = Innertube.create({ generate_session_locally: true });
  }
  return innertubePromise;
}

const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

export function extractVideoId(input: string): string {
  const trimmed = input.trim();
  if (VIDEO_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`URL do YouTube inválida: "${input}"`);
  }

  const host = url.hostname.replace(/^www\./, '');

  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    if (VIDEO_ID_PATTERN.test(id)) return id;
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (url.pathname === '/watch') {
      const id = url.searchParams.get('v');
      if (id && VIDEO_ID_PATTERN.test(id)) return id;
    }
    const shortsMatch = url.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch) return shortsMatch[1];
    const embedMatch = url.pathname.match(/^\/embed\/([a-zA-Z0-9_-]{11})/);
    if (embedMatch) return embedMatch[1];
    const liveMatch = url.pathname.match(/^\/live\/([a-zA-Z0-9_-]{11})/);
    if (liveMatch) return liveMatch[1];
  }

  throw new Error(`Não foi possível extrair o ID do vídeo de: "${input}"`);
}

export interface TranscriptResult {
  videoId: string;
  title: string;
  channel: string;
  url: string;
  language: string;
  availableLanguages: string[];
  transcript: TranscriptLine[];
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
};

function decodeEntities(text: string): string {
  return text
    .replace(/&(#\d+|#x[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
      if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16));
      if (entity.startsWith('#')) return String.fromCodePoint(parseInt(entity.slice(1), 10));
      return NAMED_ENTITIES[entity] ?? match;
    })
    .replace(/<[^>]+>/g, '');
}

export interface TranscriptLine {
  /** Início da legenda, em segundos, com a precisão original do YouTube (não arredondado). */
  start: number;
  text: string;
}

function parseTimedText(xml: string): TranscriptLine[] {
  const lines: TranscriptLine[] = [];
  const regex = /<text start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const decoded = decodeEntities(match[2]).trim();
    if (decoded.length > 0) lines.push({ start: parseFloat(match[1]), text: decoded });
  }
  return lines;
}

interface CaptionTrack {
  base_url: string;
  name: { text: string };
  language_code: string;
  kind?: string;
}

export async function getTranscript(inputUrl: string, language?: string): Promise<TranscriptResult> {
  const videoId = extractVideoId(inputUrl);
  const yt = await getInnertube();
  const info = await yt.getInfo(videoId);

  const tracks: CaptionTrack[] = (info.captions as any)?.caption_tracks ?? [];
  if (tracks.length === 0) {
    throw new Error(`Vídeo ${videoId} não tem legendas/transcrição disponível.`);
  }

  const availableLanguages = tracks.map((t) => t.name.text);

  let track: CaptionTrack | undefined;
  if (language) {
    track = tracks.find((t) => t.name.text === language || t.language_code === language);
    if (!track) {
      throw new Error(
        `Idioma "${language}" não disponível para o vídeo ${videoId}. Idiomas disponíveis: ${availableLanguages.join(', ')}`
      );
    }
  } else {
    track = tracks.find((t) => t.kind !== 'asr') ?? tracks[0];
  }

  const response = await fetch(track.base_url);
  if (!response.ok) {
    throw new Error(`Falha ao baixar legenda do vídeo ${videoId}: HTTP ${response.status}`);
  }
  const xml = await response.text();
  const transcript = parseTimedText(xml);

  const basicInfo: any = info.basic_info;

  return {
    videoId,
    title: basicInfo.title ?? '',
    channel: basicInfo.author ?? basicInfo.channel?.name ?? '',
    url: `https://www.youtube.com/watch?v=${videoId}`,
    language: track.name.text,
    availableLanguages,
    transcript,
  };
}
