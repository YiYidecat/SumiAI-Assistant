import { Component, computed, inject, signal, HostBinding, HostListener, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AppNavigationService } from '../../services/app-navigation.service';
import { IconModule, IconService } from 'carbon-components-angular';
import ChatBot16 from '@carbon/icons/es/chat-bot/16';
import RequestQuote16 from '@carbon/icons/es/request-quote/16';
import Result16 from '@carbon/icons/es/result/16';
import IbmWatsonLanguageTranslator16 from '@carbon/icons/es/ibm-watson--language-translator/16';
import Launch16 from '@carbon/icons/es/launch/16';
import Contrast16 from '@carbon/icons/es/contrast/16';
import TextSmallCaps16 from '@carbon/icons/es/text--small-caps/16';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, IconModule],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.css',
})
export class SidebarComponent {
  private readonly navigation = inject(AppNavigationService);
  private readonly iconService = inject(IconService);

  /** Whether the mobile drawer is open */
  readonly isMobileOpen = signal(false);

  /** Bind the open class on :host so the CSS drawer animation works */
  @HostBinding('class.sidebar--open')
  get sidebarOpenClass() {
    return this.isMobileOpen();
  }

  constructor() {
    this.iconService.registerAll([
      ChatBot16,
      RequestQuote16,
      Result16,
      IbmWatsonLanguageTranslator16,
      Launch16,
      Contrast16,
      TextSmallCaps16
    ]);
  }

  openDrawer() {
    this.isMobileOpen.set(true);
  }

  closeDrawer() {
    this.isMobileOpen.set(false);
  }

  toggleDrawer() {
    this.isMobileOpen.update(v => !v);
  }

  navItems = computed(() => this.navigation.getPrimaryNav());
  accessibilityActions = computed(() => this.navigation.getAccessibilityActions());
}
