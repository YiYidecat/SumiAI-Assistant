import { Injectable } from '@angular/core';
import {
  ChatLandingContent,
  EditingToolContent,
  TranslateContent,
} from '../types/chat.types';

const CHAT_LANDING_CONTENT: ChatLandingContent = {
  titlePrefix: 'Ask',
  titleHighlight: 'ITU AI',
  titleSuffix: 'what you are looking for?',
  inputPlaceholder: 'Ask anything related to ITU',
  examplesLabel: 'Example of queries:',
  exampleQueries: [
    { id: 'latest-documents', text: 'Find the latest documents under discussion' },
    { id: 'director-candidates', text: 'List director candidates with biographies' },
    { id: 'past-conferences', text: 'Provide links to past PP conferences' },
  ],
};

const EDITING_TOOL_CONTENT: EditingToolContent = {
  titlePrefix: 'Draft it.',
  titleHighlight: 'ITU AI',
  titleSuffix: 'refines it.',
  inputPlaceholder: 'Paste your content to improve it.'
};

const TRANSLATE_CONTENT: TranslateContent = {
  titlePrefix: 'Write it or Upload it.',
  titleHighlight: 'ITU AI',
  titleSuffix: 'translates it.',
  inputPlaceholder: 'Write or drop your content here.',
  languages: [
    { id: 'en', label: 'English' },
    { id: 'zh-cn', label: '简体中文' },
    { id: 'zh-tw', label: '繁體中文' },
    { id: 'fr', label: 'Français' },
    { id: 'es', label: 'Español' },
    { id: 'ar', label: 'العربية' },
    { id: 'ru', label: 'Русский' },
  ],
  engines: [
    { id: 'itu-azure', label: 'ITU translate - Azure' },
    { id: 'itu-deepl', label: 'ITU translate - DeepL' },
    { id: 'itu-google', label: 'ITU translate - Google' },
  ],
  defaultInputLanguageId: 'en',
  defaultOutputLanguageId: 'zh-cn',
  defaultEngineId: 'itu-azure',
};

@Injectable({
  providedIn: 'root',
})

export class LandingContentService {
  getChatLandingContent(): ChatLandingContent { 
    return CHAT_LANDING_CONTENT;
  }

  getEditingToolContent(): EditingToolContent {
     return EDITING_TOOL_CONTENT;
  }

  getTranslateContent(): TranslateContent {
    return TRANSLATE_CONTENT;
  }
}
