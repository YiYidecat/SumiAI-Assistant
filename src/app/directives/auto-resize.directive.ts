import { Directive, ElementRef, HostListener, AfterViewInit } from '@angular/core';

@Directive({
  selector: '[appAutoResize]',
  standalone: true
})
export class AutoResizeDirective implements AfterViewInit {
  constructor(private el: ElementRef<HTMLTextAreaElement>) {}

  ngAfterViewInit() {
    this.adjustHeight();
  }

  @HostListener('input')
  onInput() {
    this.adjustHeight();
  }

  private adjustHeight() {
    const textarea = this.el.nativeElement;
    // Reset height to auto to correctly shrink if text is deleted
    textarea.style.height = 'auto';
    // Set height to match scrollHeight
    textarea.style.height = `${textarea.scrollHeight}px`;
  }
}
