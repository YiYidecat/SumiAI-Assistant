import { Injectable } from '@angular/core';
import { NavItem, SidebarAction } from '../models';

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { id: 'ai-agent', label: 'PP Info Desk Agent', icon: 'chat-bot', route: '/ai-agent', exactMatch: false },
  { id: 'editing-tool', label: 'Editing Tool', icon: 'request-quote', route: '/editing-tool' },
  { id: 'pp-document-agent', label: 'PP Documents Agent', icon: 'result', route: '/pp-documents-agent' },
  { id: 'translate', label: 'Translate', icon: 'ibm-watson--language-translator', route: '/translate' },
];

const ACCESSIBILITY_ACTIONS: SidebarAction[] = [
  { id: 'contrast', label: 'Accessibility color contrast', icon: 'contrast' },
  { id: 'typography', label: 'Accessibility typography', icon: 'text--small-caps' },
];

@Injectable({
  providedIn: 'root',
})
export class AppNavigationService {
  getPrimaryNav(): NavItem[] {
    return PRIMARY_NAV_ITEMS;
  }

  getAccessibilityActions(): SidebarAction[] {
    return ACCESSIBILITY_ACTIONS;
  }
}
