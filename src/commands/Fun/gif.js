import sharp from 'sharp';
import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { logger } from '../../utils/logger.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { errorEmbed } from '../../utils/embeds.js';
import {
  addSharedMediaOptions,
  fetchSourceBuffer,
  sanitizeFilename,
  buildAttachment,
} from '../../utils/mediaCaption.js';

export default {
  data: addSharedMediaOptions(
    new SlashCommandBuilder()
      .setName('gif')
      .setDescription('Converts an image into a GIF')
  ),
  category: 'Fun',

  async execute(interaction) {
    const ephemeral = interaction.options.getBoolean('ephemeral') ?? false;
    const spoiler = interaction.options.getBoolean('spoiler') ?? false;
    const filename = interaction.options.getString('filename');
    const alt = interaction.options.getString('alt');

    await interaction.deferReply({
      flags: ephemeral ? MessageFlags.Ephemeral : undefined,
    });

    try {
      const source = await fetchSourceBuffer(interaction);
      const gifBuffer = await sharp(source, { animated: true }).gif().toBuffer();
      const attachment = buildAttachment(
        gifBuffer,
        sanitizeFilename(filename ?? 'output', 'gif'),
        alt,
        spoiler
      );

      await InteractionHelper.safeReply(interaction, { files: [attachment] });
      logger.debug(`Gif command executed by user ${interaction.user.id} in guild ${interaction.guildId}`);
    } catch (err) {
      logger.error(`Gif command failed: ${err.message}`);
      await InteractionHelper.safeReply(interaction, {
        embeds: [errorEmbed('GIF Error', err.message ?? 'Could not convert image to GIF.')],
      });
    }
  },
};
