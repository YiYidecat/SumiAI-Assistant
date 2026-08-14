import { Routes } from '@angular/router';
import { authGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'ai-agent',
  },
  {
    path: 'login',
    loadComponent: () => import('./components/pages/login/login.component').then(m => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () => import('./components/pages/register/register.component').then(m => m.RegisterComponent),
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
    canActivate: [authGuard],
    loadComponent: () => import('./components/pages/pp-documents-agent/pp-documents-agent.component').then(m => m.PpDocumentsAgentComponent),
  },
  {
    path: 'pp-documents-agent/chat/:sessionId',
    canActivate: [authGuard],
    loadComponent: () => import('./components/pages/chat-conversation/chat-conversation.component').then(m => m.ChatConversationComponent),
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
    loadComponent: () => import('./components/pages/error-page/error-page.component').then(m => m.ErrorPageComponent),
  },
];
