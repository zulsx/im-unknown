import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
} from 'discord.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.join(__dirname, '../../../jailed_users.json');

function loadJailData() {
  if (!fs.existsSync(DATA_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (error) {
    console.error('Failed to read jailed_users.json:', error);
    return {};
  }
}

function saveJailData(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.error('Failed to write jailed_users.json:', error);
  }
}

async function getOrCreateJailChannel(guild, jailRole) {
  let jailChannel = guild.channels.cache.find(
    (ch) => ch.type === ChannelType.GuildText && ch.name.toLowerCase() === 'jail'
  );

  if (!jailChannel) {
    jailChannel = await guild.channels.create({
      name: 'jail',
      type: ChannelType.GuildText,
      permissionOverwrites: [
        {
          id: guild.id,
          deny: [PermissionFlagsBits.ViewChannel],
        },
        {
          id: jailRole.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        },
      ],
    });
  }

  return jailChannel;
}

async function lockDownChannelsForRole(guild, jailRole) {
  const jailChannel = await getOrCreateJailChannel(guild, jailRole);

  for (const [, channel] of guild.channels.cache) {
    if (!channel.permissionOverwrites) continue;

    if (channel.id === jailChannel.id) {
      await channel.permissionOverwrites
        .edit(guild.id, { ViewChannel: false })
        .catch(() => {});
      await channel.permissionOverwrites
        .edit(jailRole.id, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
        })
        .catch(() => {});
    } else {
      await channel.permissionOverwrites
        .edit(jailRole.id, {
          ViewChannel: false,
          Connect: false,
          Speak: false,
          SendMessages: false,
        })
        .catch(() => {});
    }
  }

  return jailChannel;
}

export const data = new SlashCommandBuilder()
  .setName('jail')
  .setDescription('Jails or unjails a member and saves/restores their roles.')
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addUserOption((option) =>
    option
      .setName('target')
      .setDescription('The member to jail or unjail')
      .setRequired(true)
  );

export async function execute(interaction) {
  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild;
  const targetUser = interaction.options.getUser('target');
  const member = await guild.members.fetch(targetUser.id).catch(() => null);

  if (!member) {
    return interaction.editReply('That user is not in this server.');
  }

  if (member.id === guild.ownerId) {
    return interaction.editReply('You cannot jail the server owner.');
  }

  if (member.id === interaction.client.user.id) {
    return interaction.editReply('I cannot jail myself.');
  }

  const botMember = await guild.members.fetchMe();
  if (member.roles.highest.position >= botMember.roles.highest.position) {
    return interaction.editReply(
      'I cannot modify that member because their highest role is equal to or above mine.'
    );
  }

  const jailRole = guild.roles.cache.find(
    (role) => role.name.toLowerCase() === 'jailed'
  );
  if (!jailRole) {
    return interaction.editReply(
      'Please create a role named `Jailed` in your server first.'
    );
  }

  if (jailRole.position >= botMember.roles.highest.position) {
    return interaction.editReply(
      'My highest role must be above the `Jailed` role.'
    );
  }

  const jailData = loadJailData();
  const isJailed =
    member.roles.cache.has(jailRole.id) || Boolean(jailData[member.id]);

  if (isJailed) {
    const savedRoleIds = jailData[member.id] || [];

    await member.roles.remove(jailRole).catch(console.error);

    const rolesToRestore = savedRoleIds.filter((roleId) => {
      const role = guild.roles.cache.get(roleId);
      return (
        role &&
        role.id !== guild.id &&
        role.position < botMember.roles.highest.position &&
        !role.managed
      );
    });

    if (rolesToRestore.length > 0) {
      await member.roles.add(rolesToRestore).catch(console.error);
    }

    delete jailData[member.id];
    saveJailData(jailData);

    return interaction.editReply('**ok.**');
  }

  const currentRoleIds = member.roles.cache
    .filter(
      (role) =>
        role.id !== guild.id &&
        role.position < botMember.roles.highest.position &&
        !role.managed
    )
    .map((role) => role.id);

  jailData[member.id] = currentRoleIds;
  saveJailData(jailData);

  await lockDownChannelsForRole(guild, jailRole);

  try {
    await member.roles.set([jailRole]);
    return interaction.editReply('**ok.**');
  } catch (error) {
    console.error('Error jailing user:', error);
    return interaction.editReply(
      'Failed to jail user. Check my role position and Manage Roles permission.'
    );
  }
}

export default {
  name: 'jail',
  description: 'Jails or unjails a member and saves/restores their roles.',
  data,
  execute,
};
