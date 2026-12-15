
import {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    AttachmentBuilder,
    ChannelType
} from "discord.js";

const sessions = new Map();
const SESSION_TIMEOUT = 15 * 60 * 1000;

function makeEmbed(state) {
    const embed = new EmbedBuilder();

    if (state.title) embed.setTitle(state.title);
    if (state.description) embed.setDescription(state.description);
    if (state.url) embed.setURL(state.url);

    if (state.color) {
        const color = state.color.replace("#", "").trim();
        if (/^[0-9a-fA-F]{6}$/.test(color)) {
            embed.setColor(parseInt(color, 16));
        }
    }

    if (state.authorName) {
        embed.setAuthor({
            name: state.authorName,
            ...(state.authorIcon ? { iconURL: state.authorIcon } : {}),
            ...(state.authorUrl ? { url: state.authorUrl } : {})
        });
    }

    if (state.footerText) {
        embed.setFooter({
            text: state.footerText,
            ...(state.footerIcon ? { iconURL: state.footerIcon } : {})
        });
    }

    if (state.thumbnail) embed.setThumbnail(state.thumbnail);
    if (state.image) embed.setImage(state.image);
    if (state.timestamp) embed.setTimestamp();

    if (state.fields?.length) {
        embed.addFields(state.fields.slice(0, 25));
    }

    return embed;
}

function makePreview(state) {
    const embeds = [...(state.extraEmbeds || [])];

    const hasMainEmbed = Boolean(
        state.title ||
        state.description ||
        state.url ||
        state.color ||
        state.authorName ||
        state.footerText ||
        state.thumbnail ||
        state.image ||
        state.fields?.length ||
        state.timestamp
    );

    if (hasMainEmbed) embeds.unshift(makeEmbed(state));

    return {
        content: state.content || null,
        embeds: embeds.slice(0, 10)
    };
}

function buildPanel(state) {
    const summary = [
        `**Conținut:** ${state.content ? "Configurat" : "Gol"}`,
        `**Embed principal:** ${state.title || state.description ? "Configurat" : "Gol"}`,
        `**Fields:** ${state.fields?.length || 0}`,
        `**Embed-uri suplimentare:** ${state.extraEmbeds?.length || 0}`,
        `**Canal:** <#${state.channelId}>`
    ].join("\n");

    const panel = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle("✦ DISCOHOOK — MESSAGE BUILDER")
        .setDescription(
            "Construiește un mesaj personalizat folosind butoanele de mai jos.\n\n" +
            summary +
            "\n\n*Modificările sunt private până când apeși Send Message.*"
        )
        .setFooter({ text: "Discohook-style builder • Sesiune privată" });

    const row1 = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("dh_content").setLabel("Content").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("dh_embed").setLabel("Embed").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("dh_fields").setLabel("Fields").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("dh_media").setLabel("Images").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("dh_author").setLabel("Author / Footer").setStyle(ButtonStyle.Secondary)
    );

    const row2 = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("dh_json_import").setLabel("JSON Import").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("dh_json_export").setLabel("JSON Export").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("dh_preview").setLabel("Preview").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("dh_send").setLabel("Send Message").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("dh_clear").setLabel("Clear").setStyle(ButtonStyle.Danger)
    );

    return { embeds: [panel], components: [row1, row2] };
}

function textInput(customId, label, style = TextInputStyle.Short, value = "", required = false, maxLength = 4000) {
    const input = new TextInputBuilder()
        .setCustomId(customId)
        .setLabel(label)
        .setStyle(style)
        .setRequired(required)
        .setMaxLength(maxLength);

    if (value) input.setValue(String(value).slice(0, maxLength));
    return input;
}

function makeModal(customId, title, inputs) {
    const modal = new ModalBuilder().setCustomId(customId).setTitle(title);

    for (const input of inputs) {
        modal.addComponents(new ActionRowBuilder().addComponents(input));
    }

    return modal;
}

async function openModal(buttonInteraction, state, type) {
    let modal;

    switch (type) {
        case "content":
            modal = makeModal("dh_modal_content", "Edit Message Content", [
                textInput("content", "Message content", TextInputStyle.Paragraph, state.content, false, 4000)
            ]);
            break;

        case "embed":
            modal = makeModal("dh_modal_embed", "Edit Embed", [
                textInput("title", "Title (max 256)", TextInputStyle.Short, state.title, false, 256),
                textInput("description", "Description (max 4000)", TextInputStyle.Paragraph, state.description, false, 4000),
                textInput("url", "Embed URL", TextInputStyle.Short, state.url, false, 500),
                textInput("color", "Color HEX, ex: #5865F2", TextInputStyle.Short, state.color, false, 7),
                textInput("timestamp", "Timestamp? type yes or no", TextInputStyle.Short, state.timestamp ? "yes" : "no", false, 3)
            ]);
            break;

        case "fields":
            modal = makeModal("dh_modal_fields", "Edit Embed Fields", [
                textInput(
                    "fields",
                    "Fields JSON array (name, value, inline)",
                    TextInputStyle.Paragraph,
                    JSON.stringify(state.fields || [], null, 2),
                    false,
                    4000
                )
            ]);
            break;

        case "media":
            modal = makeModal("dh_modal_media", "Edit Embed Images", [
                textInput("thumbnail", "Thumbnail URL", TextInputStyle.Short, state.thumbnail, false, 500),
                textInput("image", "Large image URL", TextInputStyle.Short, state.image, false, 500)
            ]);
            break;

        case "author":
            modal = makeModal("dh_modal_author", "Edit Author and Footer", [
                textInput("authorName", "Author name", TextInputStyle.Short, state.authorName, false, 256),
                textInput("authorIcon", "Author icon URL", TextInputStyle.Short, state.authorIcon, false, 500),
                textInput("authorUrl", "Author URL", TextInputStyle.Short, state.authorUrl, false, 500),
                textInput("footerText", "Footer text", TextInputStyle.Short, state.footerText, false, 2048),
                textInput("footerIcon", "Footer icon URL", TextInputStyle.Short, state.footerIcon, false, 500)
            ]);
            break;

        case "json_import":
            modal = makeModal("dh_modal_json", "Import Discord Message JSON", [
                textInput("json", "Paste message JSON", TextInputStyle.Paragraph, "", true, 4000)
            ]);
            break;
    }

    await buttonInteraction.showModal(modal);

    try {
        const submitted = await buttonInteraction.awaitModalSubmit({
            time: 120000,
            filter: (i) => i.user.id === buttonInteraction.user.id
        });

        const get = (id) => submitted.fields.getTextInputValue(id);

        if (type === "content") {
            state.content = get("content");
        }

        if (type === "embed") {
            state.title = get("title");
            state.description = get("description");
            state.url = get("url");
            state.color = get("color");
            state.timestamp = get("timestamp").trim().toLowerCase() === "yes";
        }

        if (type === "fields") {
            const parsed = JSON.parse(get("fields") || "[]");

            if (!Array.isArray(parsed)) {
                throw new Error("Fields trebuie să fie un array JSON.");
            }

            if (parsed.length > 25) {
                throw new Error("Discord permite maximum 25 de fields într-un embed.");
            }

            state.fields = parsed.map((field) => ({
                name: String(field.name || "Field").slice(0, 256),
                value: String(field.value || " ").slice(0, 1024),
                inline: Boolean(field.inline)
            }));
        }

        if (type === "media") {
            state.thumbnail = get("thumbnail");
            state.image = get("image");
        }

        if (type === "author") {
            state.authorName = get("authorName");
            state.authorIcon = get("authorIcon");
            state.authorUrl = get("authorUrl");
            state.footerText = get("footerText");
            state.footerIcon = get("footerIcon");
        }

        if (type === "json_import") {
            const parsed = JSON.parse(get("json"));
            state.content = parsed.content || "";

            if (!Array.isArray(parsed.embeds)) {
                throw new Error("JSON-ul trebuie să conțină un array numit embeds.");
            }

            if (parsed.embeds.length > 10) {
                throw new Error("Discord permite maximum 10 embed-uri într-un mesaj.");
            }

            const [first, ...rest] = parsed.embeds;
            state.extraEmbeds = rest.map((embed) => EmbedBuilder.from(embed).toJSON());

            if (first) {
                const embed = EmbedBuilder.from(first).toJSON();

                state.title = embed.title || "";
                state.description = embed.description || "";
                state.url = embed.url || "";
                state.color = typeof embed.color === "number"
                    ? `#${embed.color.toString(16).padStart(6, "0")}`
                    : "";
                state.thumbnail = embed.thumbnail?.url || "";
                state.image = embed.image?.url || "";
                state.authorName = embed.author?.name || "";
                state.authorIcon = embed.author?.icon_url || "";
                state.authorUrl = embed.author?.url || "";
                state.footerText = embed.footer?.text || "";
                state.footerIcon = embed.footer?.icon_url || "";
                state.fields = embed.fields || [];
                state.timestamp = Boolean(embed.timestamp);
            }
        }

        sessions.set(buttonInteraction.user.id, state);
        await submitted.update(buildPanel(state));

    } catch (error) {
        if (error?.code === "InteractionCollectorError") return;

        const message = error instanceof SyntaxError
            ? "JSON invalid. Verifică sintaxa și încearcă din nou."
            : error.message || "A apărut o eroare la actualizarea mesajului.";

        await buttonInteraction.followUp({
            content: `❌ ${message}`,
            ephemeral: true
        }).catch(() => {});
    }
}

export default {
    data: new SlashCommandBuilder()
        .setName("discohook")
        .setDescription("Deschide constructorul de mesaje în stil Discohook.")
        .addChannelOption((option) =>
            option
                .setName("canal")
                .setDescription("Canalul în care va fi trimis mesajul.")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setRequired(false)
        ),

    async execute(interaction, config, client) {
        if (!interaction.inGuild()) {
            return interaction.reply({
                content: "❌ Această comandă poate fi folosită doar într-un server.",
                ephemeral: true
            });
        }

        const targetChannel = interaction.options.getChannel("canal") || interaction.channel;
        const botMember = interaction.guild.members.me;

        if (!targetChannel.permissionsFor(botMember)?.has([
            "ViewChannel",
            "SendMessages",
            "EmbedLinks"
        ])) {
            return interaction.reply({
                content: "❌ Nu am permisiunile necesare pentru a trimite mesaje și embed-uri în acel canal.",
                ephemeral: true
            });
        }

        const state = {
            channelId: targetChannel.id,
            content: "",
            title: "",
            description: "",
            url: "",
            color: "#5865F2",
            authorName: "",
            authorIcon: "",
            authorUrl: "",
            footerText: "",
            footerIcon: "",
            thumbnail: "",
            image: "",
            timestamp: false,
            fields: [],
            extraEmbeds: []
        };

        sessions.set(interaction.user.id, state);

        await interaction.reply({
            ...buildPanel(state),
            ephemeral: true
        });

        const panelMessage = await interaction.fetchReply();

        const collector = panelMessage.createMessageComponentCollector({
            time: SESSION_TIMEOUT,
            filter: (componentInteraction) => componentInteraction.user.id === interaction.user.id
        });

        collector.on("collect", async (buttonInteraction) => {
            const current = sessions.get(interaction.user.id);

            if (!current) {
                return buttonInteraction.reply({
                    content: "Sesiunea a expirat. Folosește din nou /discohook.",
                    ephemeral: true
                });
            }

            const id = buttonInteraction.customId;

            if (id === "dh_content") return openModal(buttonInteraction, current, "content");
            if (id === "dh_embed") return openModal(buttonInteraction, current, "embed");
            if (id === "dh_fields") return openModal(buttonInteraction, current, "fields");
            if (id === "dh_media") return openModal(buttonInteraction, current, "media");
            if (id === "dh_author") return openModal(buttonInteraction, current, "author");
            if (id === "dh_json_import") return openModal(buttonInteraction, current, "json_import");

            if (id === "dh_json_export") {
                const payload = makePreview(current);

                const attachment = new AttachmentBuilder(
                    Buffer.from(JSON.stringify(payload, null, 2), "utf8"),
                    { name: "discohook-message.json" }
                );

                return buttonInteraction.reply({
                    content: "📦 JSON-ul mesajului tău este gata.",
                    files: [attachment],
                    ephemeral: true
                });
            }

            if (id === "dh_preview") {
                const preview = makePreview(current);

                if (!preview.content && preview.embeds.length === 0) {
                    return buttonInteraction.reply({
                        content: "Nu ai adăugat încă un conținut sau un embed.",
                        ephemeral: true
                    });
                }

                return buttonInteraction.reply({
                    content: preview.content || undefined,
                    embeds: preview.embeds,
                    ephemeral: true
                });
            }

            if (id === "dh_clear") {
                Object.assign(current, {
                    content: "",
                    title: "",
                    description: "",
                    url: "",
                    color: "#5865F2",
                    authorName: "",
                    authorIcon: "",
                    authorUrl: "",
                    footerText: "",
                    footerIcon: "",
                    thumbnail: "",
                    image: "",
                    timestamp: false,
                    fields: [],
                    extraEmbeds: []
                });

                sessions.set(interaction.user.id, current);
                return buttonInteraction.update(buildPanel(current));
            }

            if (id === "dh_send") {
                const payload = makePreview(current);

                if (!payload.content && payload.embeds.length === 0) {
                    return buttonInteraction.reply({
                        content: "❌ Adaugă un conținut sau cel puțin un embed înainte de trimitere.",
                        ephemeral: true
                    });
                }

                try {
                    const channel = await interaction.guild.channels.fetch(current.channelId);

                    if (!channel || !channel.isTextBased()) {
                        return buttonInteraction.reply({
                            content: "❌ Canalul selectat nu mai este disponibil.",
                            ephemeral: true
                        });
                    }

                    await channel.send(payload);

                    return buttonInteraction.reply({
                        content: `✅ Mesajul a fost trimis cu succes în ${channel}.`,
                        ephemeral: true
                    });

                } catch (error) {
                    console.error("[Discohook] Send error:", error);

                    return buttonInteraction.reply({
                        content: "❌ Nu am putut trimite mesajul. Verifică permisiunile și conținutul embed-ului.",
                        ephemeral: true
                    });
                }
            }
        });

        collector.on("end", () => {
            sessions.delete(interaction.user.id);

            interaction.editReply({
                content: "⌛ Sesiunea Discohook a expirat. Folosește din nou `/discohook` pentru a crea un mesaj.",
                embeds: [],
                components: []
            }).catch(() => {});
        });
    }
};
