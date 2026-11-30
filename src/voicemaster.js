import {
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

const PREFIX = ",";
const GREY_ACCENT = 0x2b2d31;

// channelId -> { ownerId, guildId }
const tempChannels = new Map();
// guildId -> { categoryId, interfaceChannelId, triggerChannelId }
const guildConfigs = new Map();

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
    new ButtonBuilder()
      .setCustomId("vm_lock")
      .setEmoji("🔒")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_unlock")
      .setEmoji("🔓")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_ghost")
      .setEmoji("🙈")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_reveal")
      .setEmoji("👁️")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_rename")
      .setEmoji("✏️")
      .setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("vm_claim")
      .setEmoji("👑")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_inc")
      .setEmoji("➕")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_dec")
      .setEmoji("➖")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_delete")
      .setEmoji("🗑️")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("vm_info")
      .setEmoji("📄")
      .setStyle(ButtonStyle.Secondary)
  );

  return [row1, row2];
}

function greyConfirmEmbed(text) {
  return new EmbedBuilder().setColor(GREY_ACCENT).setDescription(text);
}

export async function handlePrefixCommand(message) {
  if (!message.guild || message.author.bot) return;
  if (!message.content.startsWith(PREFIX)) return;

  const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
  const cmd = args.shift()?.toLowerCase();
  const sub = args.shift()?.toLowerCase();

  if (cmd !== "voicemaster" || sub !== "setup") return;

  if (!message.member.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    return message.reply({
      embeds: [greyConfirmEmbed("You need **Manage Channels** permission to run this.")],
    });
  }

  const category = await message.guild.channels.create({
    name: "VoiceMaster",
    type: ChannelType.GuildCategory,
  });

  const interfaceChannel = await message.guild.channels.create({
    name: "interface",
    type: ChannelType.GuildText,
    parent: category.id,
    permissionOverwrites: [
      {
        id: message.guild.roles.everyone.id,
        allow: [PermissionsBitField.Flags.ViewChannel],
        deny: [PermissionsBitField.Flags.SendMessages],
      },
    ],
  });

  const triggerChannel = await message.guild.channels.create({
    name: "Join to Create",
    type: ChannelType.GuildVoice,
    parent: category.id,
  });

  guildConfigs.set(message.guild.id, {
    categoryId: category.id,
    interfaceChannelId: interfaceChannel.id,
    triggerChannelId: triggerChannel.id,
  });

  await interfaceChannel.send({
    embeds: [buildInterfaceEmbed()],
    components: buildInterfaceRows(),
  });

  await message.reply({
    embeds: [
      greyConfirmEmbed(`<@${message.author.id}>: VoiceMaster interface has been **setup successfully**`),
    ],
  });
}

export async function handleVoiceStateUpdate(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;

  const config = guildConfigs.get(guild.id);

  if (
    config &&
    newState.channelId === config.triggerChannelId &&
    oldState.channelId !== config.triggerChannelId &&
    newState.member &&
    !newState.member.user.bot
  ) {
    const tempChannel = await guild.channels.create({
      name: `${newState.member.user.username}'s vc`,
      type: ChannelType.GuildVoice,
      parent: config.categoryId,
      permissionOverwrites: [
        {
          id: newState.member.id,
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
      ownerId: newState.member.id,
      guildId: guild.id,
    });

    try {
      await newState.member.voice.setChannel(tempChannel);
    } catch {
      await tempChannel.delete().catch(() => {});
      tempChannels.delete(tempChannel.id);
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
