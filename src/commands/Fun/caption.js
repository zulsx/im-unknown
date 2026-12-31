import sharp from 'sharp';
import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { logger } from '../../utils/logger.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { errorEmbed } from '../../utils/embeds.js';
import {
  addSharedMediaOptions,
  fetchSourceBuffer,
  sanitizeFilename,
  buildCaptionBanner,
  buildAttachment,
} from '../../utils/mediaCaption.js';

export default {
  data: addSharedMediaOptions(
    new SlashCommandBuilder()
      .setName('caption')
      .setDescription('Adds a caption to an image')
      .addStringOption((opt) =>
        opt.setName('text').setDescription('Caption text').setRequired(true)
      )
      .addBooleanOption((opt) =>
        opt.setName('togif').setDescription('Force GIF output')
      )
      .addBooleanOption((opt) =>
        opt
          .setName('noegg')
          .setDescription('Disable... something. Not saying what it is though.')
      )
      .addStringOption((opt) =>
        opt
          .setName('font')
          .setDescription('Specify the font you want to use (default: futura)')
          .addChoices(
            { name: 'futura', value: 'futura' },
            { name: 'arial', value: 'arial' },
            { name: 'impact', value: 'impact' },
            { name: 'comic', value: 'comic' }
          )
      )
  ),
  category: 'Fun',

  async execute(interaction) {
    const ephemeral = interaction.options.getBoolean('ephemeral') ?? false;
    const spoiler = interaction.options.getBoolean('spoiler') ?? false;
    const filename = interaction.options.getString('filename');
    const alt = interaction.options.getString('alt');
    const text = interaction.options.getString('text', true);
    const toGif = interaction.options.getBoolean('togif') ?? false;
    const noegg = interaction.options.getBoolean('noegg') ?? false;
    const font = interaction.options.getString('font') ?? 'futura';

    await interaction.deferReply({
      flags: ephemeral ? MessageFlags.Ephemeral : undefined,
    });

    try {
      const source = await fetchSourceBuffer(interaction);
      const meta = await sharp(source, { animated: true }).metadata();
      const width = meta.width || 512;
      const pages = meta.pages || 1;
      const outputAsGif = toGif || pages > 1;

      const { bannerBuffer, bannerHeight } = await buildCaptionBanner(
        width,
        text,
        font,
        noegg
      );

      const baseImg = await sharp(source, { animated: false })
        .resize({ width })
        .png()
        .toBuffer();
      const baseHeight = (await sharp(baseImg).metadata()).height || width;

      const composited = sharp({
        create: {
          width,
          height: bannerHeight + baseHeight,
          channels: 4,
          background: { r: 255, g: 255, b: 255, alpha: 1 },
        },
      }).composite([
        { input: bannerBuffer, top: 0, left: 0 },
        { input: baseImg, top: bannerHeight, left: 0 },
      ]);

      const outputBuffer = outputAsGif
        ? await composited.gif().toBuffer()
        : await composited.png().toBuffer();

      const attachment = buildAttachment(
        outputBuffer,
        sanitizeFilename(filename ?? 'caption', outputAsGif ? 'gif' : 'png'),
        alt,
        spoiler
      );

      await InteractionHelper.safeReply(interaction, { files: [attachment] });
      logger.debug(`Caption command executed by user ${interaction.user.id} in guild ${interaction.guildId}`);
    } catch (err) {
      logger.error(`Caption command failed: ${err.message}`);
      await InteractionHelper.safeReply(interaction, {
        embeds: [errorEmbed('Caption Error', err.message ?? 'Could not caption image.')],
      });
    }
  },
};
