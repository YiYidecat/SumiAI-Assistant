/**
 * Content domain models - Business entities for page content configuration
 */

export interface ExampleQuery {
  id: string;
  text: string;
}

export interface ChatLandingContent {
  eyebrow?: string;
  titlePrefix: string;
  titleHighlight: string;
  titleSuffix: string;
  inputPlaceholder: string;
  examplesLabel: string;
  exampleQueries: ExampleQuery[];
}

export interface EditingToolContent {
  titlePrefix: string;
  titleHighlight: string;
  titleSuffix: string;
  inputPlaceholder: string;
}

export interface LanguageOption {
  id: string;
  label: string;
}

export interface TranslationEngineOption {
  id: string;
  label: string;
}

export interface TranslateContent {
  titlePrefix: string;
  titleHighlight: string;
  titleSuffix: string;
  inputPlaceholder: string;
  languages: LanguageOption[];
  engines: TranslationEngineOption[];
  defaultInputLanguageId: string;
  defaultOutputLanguageId: string;
  defaultEngineId: string;
}
