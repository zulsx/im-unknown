import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { AttachmentBuilder } from 'discord.js';

const FONTS_DIR = path.resolve('./fonts');

const FONT_MAP = {
  futura: path.join(FONTS_DIR, 'Futura.ttf'),
  arial: path.join(FONTS_DIR, 'Arial.ttf'),
  impact: path.join(FONTS_DIR, 'Impact.ttf'),
  comic: path.join(FONTS_DIR, 'ComicSans.ttf'),
};

export function addSharedMediaOptions(builder) {
  return builder
    .addAttachmentOption((opt) =>
      opt.setName('image').setDescription('An image/GIF attachment')
    )
    .addStringOption((opt) =>
      opt.setName('link').setDescription('An image/GIF URL')
    )
    .addBooleanOption((opt) =>
      opt.setName('spoiler').setDescription('Attempt to send output as a spoiler')
    )
    .addBooleanOption((opt) =>
      opt
        .setName('ephemeral')
        .setDescription('Attempt to send output as an ephemeral/temporary response')
    )
    .addStringOption((opt) =>
      opt.setName('filename').setDescription('Custom filename of the resulting media')
    )
    .addStringOption((opt) =>
      opt.setName('alt').setDescription('Alt text in the resulting media')
    );
}

export function sanitizeFilename(name, ext) {
  const base = (name || 'output')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${base}.${ext}`;
}

export async function fetchSourceBuffer(interaction) {
  const attachment = interaction.options.getAttachment('image');
  const link = interaction.options.getString('link');
  const url = attachment?.url ?? link;

  if (!url) {
    throw new Error('Provide either an `image` attachment or a `link` URL.');
  }

  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP/HTTPS URLs are supported.');
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch media (HTTP ${res.status}).`);
  }

  return Buffer.from(await res.arrayBuffer());
}

function escapeXml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function wrapText(text, maxCharsPerLine) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxCharsPerLine) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function buildCaptionBanner(width, text, fontKey = 'futura', noegg = false) {
  const displayText = !noegg && Math.random() < 0.01 ? `${text} ✨` : text;
  const maxChars = Math.max(12, Math.floor(width / 22));
  const lines = wrapText(displayText, maxChars);

  const fontSize = Math.max(24, Math.min(56, Math.floor(width / 14)));
  const lineHeight = Math.round(fontSize * 1.25);
  const paddingY = Math.round(fontSize * 0.7);
  const bannerHeight = lines.length * lineHeight + paddingY * 2;

  const fontPath = FONT_MAP[fontKey] ?? FONT_MAP.futura;
  const fontFamily = fs.existsSync(fontPath) ? fontKey : 'sans-serif';

  const tspans = lines
    .map((line, i) => {
      const y = paddingY + fontSize + i * lineHeight;
      return `<tspan x="${width / 2}" y="${y}">${escapeXml(line)}</tspan>`;
    })
    .join('');

  const svg = `
    <svg width="${width}" height="${bannerHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#ffffff" />
      <text
        text-anchor="middle"
        fill="#000000"
        font-family="${escapeXml(fontFamily)}, Arial, Helvetica, sans-serif"
        font-size="${fontSize}"
        font-weight="700"
      >${tspans}</text>
    </svg>
  `;

  const bannerBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return { bannerBuffer, bannerHeight };
}

export function buildAttachment(buffer, name, alt, spoiler) {
  const file = new AttachmentBuilder(buffer, {
    name,
    description: alt || undefined,
  });
  if (spoiler) file.setSpoiler(true);
  return file;
}
