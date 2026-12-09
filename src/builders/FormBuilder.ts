export type FormInputStyleName = 'Short' | 'Paragraph' | 'short' | 'paragraph';

export interface FormInputData {
  id: string;
  customId?: string;
  label: string;
  style: 'short' | 'paragraph';
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  value?: string;
}

export interface FormInputInit {
  id?: string;
  customId?: string;
  label: string;
  style?: FormInputStyleName | 1 | 2;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  value?: string;
}

/**
 * Text input builder for use inside a FormBuilder.
 */
export class FormInputBuilder {
  private readonly data: Partial<FormInputData> = {
    style: 'short',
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

  setStyle(style: FormInputStyleName | 1 | 2): this {
    this.data.style =
      style === 'Paragraph' || style === 'paragraph' || style === 2 ? 'paragraph' : 'short';
    return this;
  }

  setPlaceholder(placeholder: string): this {
    this.data.placeholder = placeholder;
    return this;
  }

  setRequired(required: boolean = true): this {
    this.data.required = required;
    return this;
  }

  setMinLength(min: number): this {
    this.data.minLength = min;
    return this;
  }

  setMaxLength(max: number): this {
    this.data.maxLength = max;
    return this;
  }

  setValue(value: string): this {
    this.data.value = value;
    return this;
  }

  toJSON(): FormInputData {
    const fieldId = this.data.id;
    if (!fieldId || !this.data.label) {
      throw new Error('FormInputBuilder requires both id and label');
    }
    return {
      id: fieldId,
      customId: fieldId,
      label: this.data.label,
      style: this.data.style ?? 'short',
      ...(this.data.placeholder ? { placeholder: this.data.placeholder } : {}),
      ...(this.data.required !== undefined ? { required: this.data.required } : {}),
      ...(this.data.minLength !== undefined ? { minLength: this.data.minLength } : {}),
      ...(this.data.maxLength !== undefined ? { maxLength: this.data.maxLength } : {}),
      ...(this.data.value !== undefined ? { value: this.data.value } : {}),
    };
  }
}

export interface FormData {
  type: 'form';
  id: string;
  customId?: string;
  title: string;
  fields: FormInputData[];
}

/**
 * Fluent builder for full-screen modal forms triggered by a bot action.
 */
export class FormBuilder {
  private id = 'form_default';
  private title = '';
  private fields: FormInputData[] = [];

  setId(id: string): this {
    this.id = id;
    return this;
  }

  /** @deprecated Use `setId` instead */
  setCustomId(customId: string): this {
    return this.setId(customId);
  }

  setTitle(title: string): this {
    this.title = title;
    return this;
  }

  addInput(input: FormInputBuilder | FormInputInit): this {
    if (input instanceof FormInputBuilder) {
      this.fields.push(input.toJSON());
    } else {
      const b = new FormInputBuilder()
        .setId(input.id ?? input.customId ?? '')
        .setLabel(input.label);
      if (input.style !== undefined) b.setStyle(input.style);
      if (input.placeholder !== undefined) b.setPlaceholder(input.placeholder);
      if (input.required !== undefined) b.setRequired(input.required);
      if (input.minLength !== undefined) b.setMinLength(input.minLength);
      if (input.maxLength !== undefined) b.setMaxLength(input.maxLength);
      if (input.value !== undefined) b.setValue(input.value);
      this.fields.push(b.toJSON());
    }
    return this;
  }

  /** @deprecated Use `addInput` instead */
  addTextInput(input: FormInputBuilder | FormInputInit): this {
    return this.addInput(input);
  }

  toJSON(): FormData {
    if (!this.title) {
      throw new Error('FormBuilder requires a title');
    }
    if (this.fields.length === 0) {
      throw new Error('FormBuilder requires at least one input field');
    }
    return {
      type: 'form',
      id: this.id,
      customId: this.id,
      title: this.title,
      fields: this.fields.map((f) => ({ ...f })),
    };
  }
}

export type TextInputStyleName = FormInputStyleName;
export type TextInputData = FormInputData;
export const InputBuilder = FormInputBuilder;
export const TextInputBuilder = FormInputBuilder;
export type ModalData = FormData;
export const ModalBuilder = FormBuilder;
