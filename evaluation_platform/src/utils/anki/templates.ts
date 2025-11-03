import type { AssembledCard } from './types';

interface TemplateContext {
  card: AssembledCard;
  frontSide?: string;
  issues: string[];
}

export interface RenderedTemplates {
  frontHtml: string;
  backHtml: string;
  issues: string[];
}

const SECTION_PATTERN = /\{\{\s*([#^])\s*([^}]+?)\s*\}\}([\s\S]*?)\{\{\s*\/\s*\2\s*\}\}/g;
const TRIPLE_BRACE_PATTERN = /\{\{\{\s*([^}]+?)\s*\}\}\}/g;
const DOUBLE_BRACE_PATTERN = /\{\{\s*([^#\/][^}]*)\}\}/g;

export function renderCardTemplates(card: AssembledCard): RenderedTemplates {
  // replicate anki's mustache-like evaluation order so cards look identical in the viewer
  const frontIssues: string[] = [];
  const frontContext: TemplateContext = { card, issues: frontIssues };
  const frontHtml = renderTemplateString(card.rawQuestionTemplate, frontContext);

  const backIssues: string[] = [];
  const backContext: TemplateContext = { card, frontSide: frontHtml, issues: backIssues };
  const backHtml = renderTemplateString(card.rawAnswerTemplate, backContext);

  return {
    frontHtml,
    backHtml,
    issues: [...frontIssues, ...backIssues],
  };
}

function renderTemplateString(template: string, context: TemplateContext): string {
  if (!template) {
    return '';
  }

  const processSections = (input: string): string => {
    return input.replace(SECTION_PATTERN, (match, sigil: string, token: string, body: string) => {
      const value = resolveTokenValue(token, context);
      const isTruthy = hasContent(value);

      if (sigil === '#') {
        return isTruthy ? processSections(body) : '';
      }

      return isTruthy ? '' : processSections(body);
    });
  };

  let output = processSections(template);

  output = output.replace(TRIPLE_BRACE_PATTERN, (match, token: string) => {
    return resolveTokenValue(token, context);
  });

  output = output.replace(DOUBLE_BRACE_PATTERN, (match, token: string) => {
    const trimmed = token.trim();
    if (!trimmed || trimmed.startsWith('!') || trimmed.startsWith('#') || trimmed.startsWith('^') || trimmed.startsWith('/')) {
      return '';
    }

    return resolveTokenValue(trimmed, context);
  });

  return output;
}

function resolveTokenValue(token: string, context: TemplateContext): string {
  const trimmed = token.trim();
  if (!trimmed) {
    return '';
  }

  if (trimmed === 'FrontSide') {
    return context.frontSide ?? '';
  }

  if (trimmed.toLowerCase() === 'tags') {
    return context.card.tags.join(' ');
  }

  const filterSeparator = trimmed.indexOf(':');
  let filter: string | null = null;
  let fieldName = trimmed;

  if (filterSeparator !== -1) {
    filter = trimmed.slice(0, filterSeparator).trim();
    fieldName = trimmed.slice(filterSeparator + 1).trim();
  }

  const value = context.card.fields[fieldName];
  if (value == null) {
    context.issues.push(`Template references missing field "${fieldName}" on card ${context.card.cardId}.`);
    return '';
  }

  if (!filter) {
    return value;
  }

  switch (filter) {
    case 'text':
    case 'text:plain':
    case 'furigana':
    case 'kana':
    case 'ruby':
      return value;
    case 'type':
      // Type-in-the-answer support is not implemented yet; surface value as plain text.
      context.issues.push(`Type-in field "${fieldName}" rendered as plain text for card ${context.card.cardId}.`);
      return value;
    default:
      context.issues.push(`Unsupported template filter "${filter}" on field "${fieldName}" for card ${context.card.cardId}.`);
      return value;
  }
}

function hasContent(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (value == null) {
    return false;
  }

  const asString = String(value);
  return asString.trim().length > 0;
}
