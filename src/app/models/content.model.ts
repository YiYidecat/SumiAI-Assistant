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

export interface FilterTab {
  id: string;
  label: string;
}

export interface ExampleCard {
  id: string;
  text: string;
  /** Tab ID this card belongs to; 'all' shows in every tab */
  tabId: string;
}

export interface PpDocumentsAgentContent {
  titlePrefix: string;
  titleHighlight: string;
  titleSuffix: string;
  subtitle: string;
  inputPlaceholder: string;
  filterTabs: FilterTab[];
  exampleCards: ExampleCard[];
}
