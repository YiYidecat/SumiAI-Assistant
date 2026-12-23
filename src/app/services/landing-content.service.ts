import { Injectable } from '@angular/core';
import {
  ChatLandingContent,
  EditingToolContent,
  TranslateContent,
  PpDocumentsAgentContent,
} from '../models';

const CHAT_LANDING_CONTENT: ChatLandingContent = {
  titlePrefix: 'Ask',
  titleHighlight: 'YiYiCat AI',
  titleSuffix: 'what you are looking for?',
  inputPlaceholder: 'Ask a question about the documents',
  examplesLabel: 'Example of queries:',
  exampleQueries: [
    { id: 'latest-documents', text: 'Find the latest documents under discussion' },
    { id: 'director-candidates', text: 'List director candidates with biographies' },
    { id: 'past-conferences', text: 'Provide links to past PP conferences' },
  ],
};

const EDITING_TOOL_CONTENT: EditingToolContent = {
  titlePrefix: 'Draft it.',
  titleHighlight: 'YiYiCat AI',
  titleSuffix: 'refines it.',
  inputPlaceholder: 'Paste your content to improve it.'
};

const TRANSLATE_CONTENT: TranslateContent = {
  titlePrefix: 'Write it or Upload it.',
  titleHighlight: 'YiYiCat AI',
  titleSuffix: 'translates it.',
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
    { id: 'yiyicat-azure', label: 'YiYiCat Translate - Azure' },
    { id: 'yiyicat-deepl', label: 'YiYiCat Translate - DeepL' },
    { id: 'yiyicat-google', label: 'YiYiCat Translate - Google' },
  ],
  defaultInputLanguageId: 'en',
  defaultOutputLanguageId: 'zh-cn',
  defaultEngineId: 'yiyicat-azure',
};

const PP_DOCUMENTS_AGENT_CONTENT: PpDocumentsAgentContent = {
  titlePrefix: 'Ask',
  titleHighlight: 'YiYiCat AI',
  titleSuffix: 'what you are looking for?',
  subtitle:
    'The current workspace covers PP-22 resolutions and contributions, plus the Constitution and Convention. More documents will be added later.',
  inputPlaceholder: 'Ask a question about the documents',
  filterTabs: [
    { id: 'all',          label: 'PP Info Desk Agent' },
    { id: 'resolutions',  label: 'Resolutions'        },
    { id: 'contributions',label: 'Contributions'      },
    { id: 'constitution', label: 'Constitution'       },
    { id: 'convention',   label: 'Convention'         },
  ],
  exampleCards: [
    {
      id: 'res-130-security',
      tabId: 'resolutions',
      text: "What does Resolution 130 say about ITU's role in building confidence and security in the use of information and communication technologies?",
    },
    {
      id: 'strategic-priorities',
      tabId: 'resolutions',
      text: 'Across the PP22 resolutions, what are the main strategic priorities for digital inclusion, cybersecurity, climate action, innovation, and sustainable development?',
    },
    {
      id: 'constitution-mandate',
      tabId: 'constitution',
      text: "How do the ITU Constitution, the ITU Convention, and Resolution 200 together define ITU's mandate for sustainable ICT development and the Connect 2030 Agenda?",
    },
    {
      id: 'convention-amendments',
      tabId: 'convention',
      text: 'What amendments to the ITU Convention were adopted at PP-22?',
    },
  ],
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

  getPpDocumentsAgentContent(): PpDocumentsAgentContent {
    return PP_DOCUMENTS_AGENT_CONTENT;
  }
}
