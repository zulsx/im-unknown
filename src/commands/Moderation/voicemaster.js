import {
  SlashCommandBuilder,
  ChannelType,
  PermissionsBitField,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";

const GREY_ACCENT = 0x2b2d31;

// channelId -> { ownerId, guildId }
export const tempChannels = new Map();
// guildId -> { categoryId, interfaceChannelId, triggerChannelId }
export const guildConfigs = new Map();

function buildInterfaceEmbed() {
  return new EmbedBuilder()
    .setColor(GREY_ACCENT)
    .setTitle("VoiceMaster Interface")
    .setDescription(
      [
        "Manage your voice channel by using the buttons below.",
        "",
        "**Button Usage**",
        "🔒 — `Lock` the voice channel",
        "🔓 — `Unlock` the voice channel",
        "🙈 — `Ghost` the voice channel",
        "👁️ — `Reveal` the voice channel",
        "✏️ — `Rename`",
        "👑 — `Claim` the voice channel",
        "➕ — `Increase` the user limit",
        "➖ — `Decrease` the user limit",
        "🗑️ — `Delete`",
        "📄 — `View channel information`",
      ].join("\n")
    );
}

function buildInterfaceRows() {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("vm_lock").setEmoji("🔒").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_unlock").setEmoji("🔓").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_ghost").setEmoji("🙈").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_reveal").setEmoji("👁️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_rename").setEmoji("✏️").setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("vm_claim").setEmoji("👑").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_inc").setEmoji("➕").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_dec").setEmoji("➖").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_delete").setEmoji("🗑️").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("vm_info").setEmoji("📄").setStyle(ButtonStyle.Secondary)
  );

  return [row1, row2];
}

function greyConfirmEmbed(text) {
  return new EmbedBuilder().setColor(GREY_ACCENT).setDescription(text);
}

export const data = new SlashCommandBuilder()
  .setName("voicemaster")
  .setDescription("VoiceMaster management commands")
  .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageChannels)
  .addSubcommand((subcommand) =>
    subcommand
      .setName("setup")
      .setDescription("Set up the VoiceMaster interface and voice category")
  );

export async function execute(interaction) {
  if (!interaction.inGuild()) {
    return interaction.reply({
      embeds: [greyConfirmEmbed("This command can only be used inside a server.")],
      ephemeral: true,
    });
  }

  const subcommand = interaction.options.getSubcommand();

  if (subcommand === "setup") {
    await interaction.deferReply({ ephemeral: true });

    const category = await interaction.guild.channels.create({
      name: "VoiceMaster",
      type: ChannelType.GuildCategory,
    });

    const interfaceChannel = await interaction.guild.channels.create({
      name: "interface",
      type: ChannelType.GuildText,
      parent: category.id,
      permissionOverwrites: [
        {
          id: interaction.guild.roles.everyone.id,
          allow: [PermissionsBitField.Flags.ViewChannel],
          deny: [PermissionsBitField.Flags.SendMessages],
        },
      ],
    });

    const triggerChannel = await interaction.guild.channels.create({
      name: "Join to Create",
      type: ChannelType.GuildVoice,
      parent: category.id,
    });

    guildConfigs.set(interaction.guild.id, {
      categoryId: category.id,
      interfaceChannelId: interfaceChannel.id,
      triggerChannelId: triggerChannel.id,
    });

    await interfaceChannel.send({
      embeds: [buildInterfaceEmbed()],
      components: buildInterfaceRows(),
    });

    return interaction.editReply({
      embeds: [
        greyConfirmEmbed(
          `<@${interaction.user.id}>: VoiceMaster interface has been **setup successfully**`
        ),
      ],
    });
  }
}

export async function handleVoiceStateUpdate(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;

  const config = guildConfigs.get(guild.id);
  const member = newState.member || oldState.member;

  if (
    config &&
    newState.channelId === config.triggerChannelId &&
    oldState.channelId !== config.triggerChannelId &&
    member &&
    !member.user.bot
  ) {
    const tempChannel = await guild.channels.create({
      name: `${member.user.username}'s vc`,
      type: ChannelType.GuildVoice,
      parent: config.categoryId,
      permissionOverwrites: [
        {
          id: member.id,
          allow: [
            PermissionsBitField.Flags.Connect,
            PermissionsBitField.Flags.Speak,
            PermissionsBitField.Flags.MoveMembers,
            PermissionsBitField.Flags.ManageChannels,
          ],
        },
      ],
    });

    tempChannels.set(tempChannel.id, {
      ownerId: member.id,
      guildId: guild.id,
    });

    try {
      await member.voice.setChannel(tempChannel);
    } catch {
      tempChannels.delete(tempChannel.id);
      await tempChannel.delete().catch(() => {});
    }
  }

  if (oldState.channelId && oldState.channelId !== newState.channelId) {
    const leftChannel = oldState.channel;
    if (leftChannel && tempChannels.has(leftChannel.id)) {
      const nonBots = leftChannel.members.filter((m) => !m.user.bot);
      if (nonBots.size === 0) {
        tempChannels.delete(leftChannel.id);
        await leftChannel.delete().catch(() => {});
      }
    }
  }
}

function getManagedVoiceChannel(interaction) {
  const vc = interaction.member?.voice?.channel;
  if (!vc || !tempChannels.has(vc.id)) {
    return { error: "You must be inside a VoiceMaster temporary voice channel." };
  }
  const meta = tempChannels.get(vc.id);
  return { vc, meta };
}

export async function handleVoiceInteraction(interaction) {
  if (interaction.isButton() && interaction.customId.startsWith("vm_")) {
    const { vc, meta, error } = getManagedVoiceChannel(interaction);
    if (error) {
      return interaction.reply({ embeds: [greyConfirmEmbed(error)], ephemeral: true });
    }

    const isOwner = meta.ownerId === interaction.user.id;
    const everyoneId = interaction.guild.roles.everyone.id;

    switch (interaction.customId) {
      case "vm_lock": {
        if (!isOwner) {
          return interaction.reply({
            embeds: [greyConfirmEmbed("Only the voice channel owner can lock this channel.")],
            ephemeral: true,
          });
        }
        await vc.permissionOverwrites.edit(everyoneId, { Connect: false });
        return interaction.reply({ embeds: [greyConfirmEmbed("Locked the voice channel.")], ephemeral: true });
      }

      case "vm_unlock": {
        if (!isOwner) {
          return interaction.reply({
            embeds: [greyConfirmEmbed("Only the voice channel owner can unlock this channel.")],
            ephemeral: true,
          });
        }
        await vc.permissionOverwrites.edit(everyoneId, { Connect: null });
        return interaction.reply({ embeds: [greyConfirmEmbed("Unlocked the voice channel.")], ephemeral: true });
      }

      case "vm_ghost": {
        if (!isOwner) {
          return interaction.reply({
            embeds: [greyConfirmEmbed("Only the voice channel owner can hide this channel.")],
            ephemeral: true,
          });
        }
        await vc.permissionOverwrites.edit(everyoneId, { ViewChannel: false });
        return interaction.reply({ embeds: [greyConfirmEmbed("Ghosted (hid) the voice channel.")], ephemeral: true });
      }

      case "vm_reveal": {
        if (!isOwner) {
          return interaction.reply({
            embeds: [greyConfirmEmbed("Only the voice channel owner can reveal this channel.")],
            ephemeral: true,
          });
        }
        await vc.permissionOverwrites.edit(everyoneId, { ViewChannel: null });
        return interaction.reply({ embeds: [greyConfirmEmbed("Revealed the voice channel.")], ephemeral: true });
      }

      case "vm_rename": {
        if (!isOwner) {
          return interaction.reply({
            embeds: [greyConfirmEmbed("Only the voice channel owner can rename this channel.")],
            ephemeral: true,
          });
        }
        const modal = new ModalBuilder()const newName = interaction.fields.getTextInputValue("vm_new_name").trim();
    if (!newName) {
      return interaction.reply({
        embeds: [greyConfirmEmbed("Channel name cannot be empty.")],
        ephemeral: true,
      });
    }

    await vc.setName(newName);
    return interaction.reply({
      embeds: [greyConfirmEmbed(`Renamed voice channel to **${newName}**.`)],
      ephemeral: true,
    });
  }
}

export default {
  data,
  execute,
  tempChannels,
  guildConfigs,
  handleVoiceStateUpdate,
  handleVoiceInteraction,
};
