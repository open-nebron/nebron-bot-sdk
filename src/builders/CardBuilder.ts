export interface CardField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface CardData {
  title?: string;
  description?: string;
  url?: string;
  color?: string | number;
  fields?: CardField[];
  image?: { url: string };
  thumbnail?: { url: string };
  footer?: { text: string; iconUrl?: string };
  timestamp?: string;
}

/**
 * Fluent builder for rich media cards attached to Nebron bot messages.
 */
export class CardBuilder {
  private readonly data: CardData;

  constructor(initial: CardData = {}) {
    this.data = {
      ...initial,
      ...(initial.fields ? { fields: initial.fields.map((f) => ({ ...f })) } : {}),
    };
  }

  setTitle(title: string): this {
    this.data.title = title;
    return this;
  }

  setDescription(description: string): this {
    this.data.description = description;
    return this;
  }

  setURL(url: string): this {
    this.data.url = url;
    return this;
  }

  setColor(color: string | number): this {
    this.data.color = color;
    return this;
  }

  addFields(...fields: Array<CardField | CardField[]>): this {
    const flat = fields.flat();
    if (!this.data.fields) {
      this.data.fields = [];
    }
    for (const f of flat) {
      this.data.fields.push({
        name: f.name,
        value: f.value,
        ...(f.inline !== undefined ? { inline: f.inline } : {}),
      });
    }
    return this;
  }

  setFields(...fields: Array<CardField | CardField[]>): this {
    this.data.fields = [];
    return this.addFields(...fields);
  }

  setImage(url: string): this {
    this.data.image = { url };
    return this;
  }

  setThumbnail(url: string): this {
    this.data.thumbnail = { url };
    return this;
  }

  setFooter(options: { text: string; iconURL?: string; iconUrl?: string } | string): this {
    if (typeof options === 'string') {
      this.data.footer = { text: options };
    } else {
      this.data.footer = {
        text: options.text,
        ...(options.iconURL || options.iconUrl
          ? { iconUrl: options.iconURL || options.iconUrl }
          : {}),
      };
    }
    return this;
  }

  setTimestamp(date: Date | number | string = new Date()): this {
    this.data.timestamp =
      date instanceof Date ? date.toISOString() : new Date(date).toISOString();
    return this;
  }

  toJSON(): CardData {
    return { ...this.data };
  }
}

export type EmbedField = CardField;
export type EmbedData = CardData;
export const EmbedBuilder = CardBuilder;
