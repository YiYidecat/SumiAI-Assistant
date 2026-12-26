import { Component, computed, inject, signal, HostBinding } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AppNavigationService } from '../../services/app-navigation.service';
import { NotificationService } from '../../services/notification.service';
import { AuthService } from '../../services/auth.service';
import { FeedbackService } from '../../services/feedback.service';
import { IconModule, IconService } from 'carbon-components-angular';
import ChatBot16 from '@carbon/icons/es/chat-bot/16';
import RequestQuote16 from '@carbon/icons/es/request-quote/16';
import Result16 from '@carbon/icons/es/result/16';
import IbmWatsonLanguageTranslator16 from '@carbon/icons/es/ibm-watson--language-translator/16';
import Launch16 from '@carbon/icons/es/launch/16';
import Contrast16 from '@carbon/icons/es/contrast/16';
import TextSmallCaps16 from '@carbon/icons/es/text--small-caps/16';
import Logout16 from '@carbon/icons/es/logout/16';

interface FeedbackTag {
  id: string;
  label: string;
}

const FEEDBACK_TAGS: FeedbackTag[] = [
  { id: 'incorrect',        label: 'Incorrect or incomplete answer' },
  { id: 'no-document',      label: "Didn't find the right document" },
  { id: 'bad-translation',  label: 'Translation was inaccurate' },
  { id: 'edits-not-applied',label: "Requested edits weren't applied" },
  { id: 'off-topic',        label: 'Off-topic / not what I asked for' },
  { id: 'slow',             label: "Slow or didn't load" },
  { id: 'tone',             label: "Tone or register wasn't appropriate" },
  { id: 'ui-bug',           label: 'UI or display bug' },
  { id: 'other',            label: 'Other' },
];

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
  private readonly notificationService = inject(NotificationService);
  private readonly feedbackService = inject(FeedbackService);
  readonly auth = inject(AuthService);

  /** Display name: prefer userInfo.username, fallback to decoding token sub */
  readonly displayName = computed(() => {
    const info = this.auth.userInfo();
    if (info?.username) return info.username;
    // Fallback: read username stored in localStorage during login
    const raw = localStorage.getItem('yiyicat_user_info');
    try { return raw ? JSON.parse(raw)?.username ?? 'User' : 'User'; } catch { return 'User'; }
  });

  /** First letter of display name, uppercased, for the avatar circle */
  readonly avatarInitial = computed(() => this.displayName().charAt(0).toUpperCase());

  /** Whether the mobile drawer is open */
  readonly isMobileOpen = signal(false);

  /** Whether the feedback panel is open */
  readonly isFeedbackOpen = signal(false);

  /** Set of selected feedback tag IDs */
  readonly selectedTagIds = signal<Set<string>>(new Set());

  /** Freeform feedback text */
  readonly feedbackText = signal('');

  /** Submit is allowed when at least one tag is selected or text is written */
  readonly canSubmit = computed(() =>
    this.selectedTagIds().size > 0 || this.feedbackText().trim().length > 0
  );

  readonly feedbackTags = FEEDBACK_TAGS;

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
      TextSmallCaps16,
      Logout16,
    ]);
  }

  openDrawer() { this.isMobileOpen.set(true); }
  closeDrawer() { this.isMobileOpen.set(false); }
  toggleDrawer() { this.isMobileOpen.update(v => !v); }

  navItems = computed(() => this.navigation.getPrimaryNav());
  accessibilityActions = computed(() => this.navigation.getAccessibilityActions());

  // ── Feedback ────────────────────────────────────────────────────────────

  toggleFeedback(): void {
    const willOpen = !this.isFeedbackOpen();
    this.isFeedbackOpen.set(willOpen);
    if (!willOpen) {
      this.resetFeedback();
    }
  }

  toggleTag(id: string): void {
    this.selectedTagIds.update(set => {
      const next = new Set(set);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  isTagSelected(id: string): boolean {
    return this.selectedTagIds().has(id);
  }

  onFeedbackInput(event: Event): void {
    this.feedbackText.set((event.target as HTMLTextAreaElement).value);
  }

  readonly highContrast = signal(false);
  readonly largeText = signal(false);

  readonly isSubmitting = signal(false);

  submitFeedback(): void {
    if (!this.canSubmit() || this.isSubmitting()) return;
    this.isSubmitting.set(true);
    this.feedbackService.submit({
      tags: Array.from(this.selectedTagIds()),
      text: this.feedbackText().trim(),
      page: window.location.pathname,
    }).subscribe({
      next: () => {
        this.isSubmitting.set(false);
        this.notificationService.show('success', 'Thank you for your feedback!');
        this.isFeedbackOpen.set(false);
        this.closeDrawer();
        this.resetFeedback();
      },
      error: () => {
        this.isSubmitting.set(false);
        this.notificationService.show('error', 'Could not submit your feedback. Please try again.');
      },
    });
  }

  toggleAccessibilityAction(id: string): void {
    if (id === 'contrast') {
      const next = !this.highContrast();
      this.highContrast.set(next);
      document.documentElement.classList.toggle('a11y-high-contrast', next);
    } else if (id === 'typography') {
      const next = !this.largeText();
      this.largeText.set(next);
      document.documentElement.classList.toggle('a11y-large-text', next);
    }
  }

  isAccessibilityActive(id: string): boolean {
    return id === 'contrast' ? this.highContrast() : this.largeText();
  }

  private resetFeedback(): void {
    this.selectedTagIds.set(new Set());
    this.feedbackText.set('');
  }
}
