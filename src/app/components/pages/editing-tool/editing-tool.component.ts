import { Component, inject } from '@angular/core';
import { ChatWindowStateService } from '../../../services/chat-window-state.service';
import { LandingContentService } from '../../../services/landing-content.service';
import { CarbonIconComponent } from '../../ui/carbon-icon/carbon-icon.component';

type EditingToolTab = 'settings' | 'history';

@Component({
  selector: 'app-editing-tool',
  standalone: true,
  templateUrl: './editing-tool.component.html',
  styleUrl: './editing-tool.component.css',
  imports: [CarbonIconComponent],
})
export class EditingToolComponent {
  private readonly chatWindowState = inject(ChatWindowStateService);
  private readonly landingContent = inject(LandingContentService);

  content = this.landingContent.getEditingToolContent();
  activeTab: EditingToolTab = 'settings';
  analysisDepth = 34;
  makeShorter = false;

  collapseEditingTool(): void {
    this.chatWindowState.collapse();
  }

  onSend(): void {
    console.log('Send editing tool content');
  }

  selectTab(tab: EditingToolTab): void {
    this.activeTab = tab;
  }

  onAnalysisDepthChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.analysisDepth = Number(target.value);
  }

  toggleMakeShorter(): void {
    this.makeShorter = !this.makeShorter;
  }
}
