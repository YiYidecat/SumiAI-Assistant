import { bootstrapApplication } from '@angular/platform-browser';
import { provideAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { ChatApiService } from './app/services/chat-api.service';
import { ChatRealApiService } from './app/services/chat-real-api.service';
import { authInterceptor } from './app/interceptors/auth.interceptor';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(routes),
    provideAnimations(),
    // Register the auth interceptor — auto-attaches Bearer token to all /api requests
    provideHttpClient(withInterceptors([authInterceptor])),
    // Real backend via FastAPI pp-docs-agent (proxied through /api).
    // To revert to the in-memory mock:
    //   import { ChatMockService } from './app/services/chat-mock.service';
    //   { provide: ChatApiService, useExisting: ChatMockService }
    { provide: ChatApiService, useExisting: ChatRealApiService },
  ],
}).catch(err => console.error(err));
