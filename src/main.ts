import { bootstrapApplication } from '@angular/platform-browser';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { ChatApiService } from './app/services/chat-api.service';
import { ChatMockService } from './app/services/chat-mock.service';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(routes),
    provideAnimations(),
    provideHttpClient(),
    // Bind the abstract ChatApiService contract to the in-memory mock.
    // To switch to the real backend: replace ChatMockService with the
    // production HttpClient-based service here — zero component changes needed.
    { provide: ChatApiService, useExisting: ChatMockService },
  ],
}).catch(err => console.error(err));
