import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'ai-agent',
  },
  {
    path: 'ai-agent',
    loadComponent: () => import('./components/pages/chat-landing/chat-landing.component').then(m => m.ChatLandingComponent),
  },
  {
    path: 'ai-agent/chat/:sessionId',
    loadComponent: () => import('./components/pages/chat-conversation/chat-conversation.component').then(m => m.ChatConversationComponent),
  },
  {
    path: 'editing-tool',
    loadComponent: () => import('./components/pages/editing-tool/editing-tool.component').then(m => m.EditingToolComponent),
  },
  {
    path: 'pp-documents-agent',
    loadComponent: () => import('./components/pages/pp-documents-agent/pp-documents-agent.component').then(m => m.PpDocumentsAgentComponent),
  },
  {
    path: 'translate',
    loadComponent: () => import('./components/pages/translate/translate.component').then(m => m.TranslateComponent),
  },
  {
    path: 'disclaimer',
    loadComponent: () => import('./components/pages/disclaimer/disclaimer.component').then(m => m.DisclaimerComponent),
  },
  {
    path: '**',
    loadComponent: () => import('./components/pages/chat-landing/chat-landing.component').then(m => m.ChatLandingComponent),
  },
];
