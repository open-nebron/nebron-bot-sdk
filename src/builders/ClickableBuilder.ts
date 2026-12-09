export type ClickableStyleName = 'Primary' | 'Secondary' | 'Danger' | 'Link';
export type ClickableStyleCode = 1 | 2 | 4 | 5;
export type ClickableStyleType = ClickableStyleName | ClickableStyleCode;

export interface ClickableData {
  type: 'clickable';
  id?: string;
  label: string;
  style: ClickableStyleType;
  url?: string;
  disabled?: boolean;
}

/**
 * Fluent builder for interactive clickable buttons inside a PanelBuilder.
 */
export class ClickableBuilder {
  private readonly data: Partial<ClickableData> = {
    type: 'clickable',
    style: 'Primary',
  };

  setId(id: string): this {
    this.data.id = id;
    return this;
  }

  /** @deprecated Use `setId` instead */
  setCustomId(customId: string): this {
    return this.setId(customId);
  }

  setLabel(label: string): this {
    this.data.label = label;
    return this;
  }

  setStyle(style: ClickableStyleType): this {
    this.data.style = style;
    return this;
  }

  setURL(url: string): this {
    this.data.url = url;
    this.data.style = 'Link';
    return this;
  }

  setDisabled(disabled: boolean = true): this {
    this.data.disabled = disabled;
    return this;
  }

  toJSON(): ClickableData {
    if (!this.data.label) {
      throw new Error('ClickableBuilder requires a label');
    }
    const isLink = this.data.style === 'Link' || this.data.style === 5;
    if (isLink && !this.data.url) {
      throw new Error('Link ClickableBuilder requires a URL');
    }
    if (!isLink && !this.data.id) {
      throw new Error('Interactive ClickableBuilder requires an id');
    }
    return {
      type: 'clickable',
      label: this.data.label,
      style: this.data.style ?? 'Primary',
      ...(this.data.id ? { id: this.data.id } : {}),
      ...(this.data.url ? { url: this.data.url } : {}),
      ...(this.data.disabled !== undefined ? { disabled: this.data.disabled } : {}),
    };
  }
}

export const ClickableStyle = {
  Primary: 'Primary',
  Secondary: 'Secondary',
  Danger: 'Danger',
  Link: 'Link',
} as const;

export type ButtonStyleName = ClickableStyleName;
export type ButtonStyleCode = ClickableStyleCode;
export type ButtonStyleType = ClickableStyleType;
export type ButtonData = ClickableData;
export const ButtonBuilder = ClickableBuilder;
export const ButtonStyle = ClickableStyle;
