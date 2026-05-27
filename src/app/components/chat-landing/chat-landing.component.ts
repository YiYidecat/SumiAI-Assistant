import { Component, ElementRef, inject, signal, ViewChild, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, NavigationStart } from '@angular/router';
import { LandingContentService } from '../../services/landing-content.service';
import { ExampleQuery } from '../../types/chat.types';
import { ButtonComponent } from '../ui/button.component';
import { CarbonIconComponent } from '../ui/carbon-icon/carbon-icon.component';
import { IconModule, IconService } from 'carbon-components-angular';
import Add16 from '@carbon/icons/es/add/16';
import Microphone16 from '@carbon/icons/es/microphone/16';
import ChevronSortDown16 from '@carbon/icons/es/chevron--sort--down/16';
import RequestQuote16 from '@carbon/icons/es/request-quote/16';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-chat-landing',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonComponent, CarbonIconComponent, IconModule],
  templateUrl: './chat-landing.component.html',
  styleUrl: './chat-landing.component.css',
})
export class ChatLandingComponent implements OnInit, OnDestroy {
  private readonly landingContent = inject(LandingContentService);
  private readonly iconService = inject(IconService);
  private readonly router = inject(Router);
  private routerSubscription!: Subscription;

  constructor() {
    this.iconService.registerAll([Add16, Microphone16, ChevronSortDown16, RequestQuote16]);
  }

  ngOnInit(): void {
    // Listen to navigation events
    this.routerSubscription = this.router.events.subscribe(event => {
      if (event instanceof NavigationStart) {
        console.log('[ChatLanding] Navigation started to:', event.url);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.routerSubscription) {
      this.routerSubscription.unsubscribe();
    }
  }

  searchQuery = signal<string>('');
  content = this.landingContent.getChatLandingContent();

  /** Controls the expanded / editing-tool-style layout */
  isFocused = false;
  
  /** Flag to prevent blur event during navigation */
  private preventBlurCollapse = false;

  @ViewChild('bottomInput') bottomInputRef!: ElementRef<HTMLInputElement>;

  onInputFocus(): void {
    if (!this.isFocused) {
      this.isFocused = true;
      console.log('[ChatLanding] isFocused set to true');
      setTimeout(() => {
        this.bottomInputRef?.nativeElement?.focus();
      });
    }
  }

  onInputBlur(): void {
    if (this.preventBlurCollapse) {
      return;
    }
    // Only collapse if textarea is empty
    if (!this.searchQuery()) {
      this.isFocused = false;
    } 
  }

  onSend(): void {
    const query = this.searchQuery();
    if (query.trim()) {
      // Future: hand off to a chat orchestration service with SSE streaming.
      this.searchQuery.set('');
    }
  }

  selectExample(query: ExampleQuery): void {
    this.searchQuery.set(query.text);
    this.isFocused = true;
  }

  /**
   * Handle Editing Tool link click to prevent blur event conflicts
   */
  onEditingToolPointerDown(event: PointerEvent): void {
    this.preventBlurCollapse = true;
    event.stopPropagation();
  }

  onEditingToolClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    void this.router.navigateByUrl('/editing-tool').finally(() => {
      this.preventBlurCollapse = false;
    });
  }
}
