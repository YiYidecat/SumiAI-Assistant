# ITU AI Platform - Angular Frontend

This is a modern, responsive Angular-based frontend client for the ITU AI Platform, featuring chat interfaces, document editing tools, translation workspaces, and document agents.

## Core Features

- **AI Agent (Chat Interface)**:
  - **Chat Landing Page**: Provides quick sample query cards, context settings, and chat history access.
  - **Chat Conversation Page**: Implements a chat interface supporting simulated streaming Server-Sent Events (SSE) responses with smooth automatic scroll-to-bottom and auto-resizing textareas.
- **Translate Workspace**:
  - Implements a file translation dropzone supporting drag-and-drop.
  - Handles a robust 3-state upload state machine (Empty dropzone -> Parallel upload progress bars -> Ready-to-download translated file cards) with interactive state transitions.
- **Editing Tool**:
  - Provides a dedicated workspace for document writing and text editing.
- **PP Documents Agent**:
  - Specialized conversational assistant for policy and project documents.
- **Error & Wildcard Routing**:
  - Includes a dedicated standalone error page displaying an offline/unplug layout, precision-positioned relative to desktop and mobile screens.

## Technical Architecture & Tech Stack

- **Framework**: Angular 18 (utilizing Standalone components, Standalone routing, and Reactive Signals).
- **Styling**: Tailwind CSS + Custom CSS for responsive layouts (using `clamp()`, fine-bordered custom design systems, and alpha hex box shadows).
- **Design Language**: Integrates elements from Carbon Components and ITU AI design specs, featuring custom typography (Gibson).
- **Icons & Visuals**: Employs Carbon Icons (`@carbon/icons`) for clean SVG rendering.

## Project Structure

```text
src/
├── app/
│   ├── components/
│   │   ├── app-shell/            # Root layout shell with responsive sidebar & mobile header
│   │   ├── sidebar/              # Navigation sidebar with brand header & history logs
│   │   ├── pages/
│   │   │   ├── chat-landing/     # Chat start portal
│   │   │   ├── chat-conversation/# Interactive chat stream page
│   │   │   ├── translate/        # File translation dashboard
│   │   │   ├── editing-tool/     # Document editing workspace
│   │   │   ├── pp-documents-agent/# Policy documents assistant
│   │   │   ├── disclaimer/       # Wrapper page for error views
│   │   │   └── error-page/       # Standalone error page with unplug design
│   │   └── ui/                   # Reusable components (e.g. file badges, carbon icon components)
│   ├── models/                   # Core TypeScript types & data contracts
│   ├── services/
│   │   ├── chat-api.service.ts   # Abstract API boundary for chat operations
│   │   ├── chat-mock.service.ts  # In-memory streaming simulator (SSE)
│   │   └── notification.service.ts# Global notification manager
│   ├── app.component.ts          # Main bootstrap component
│   └── app.routes.ts             # Application routing mapping
├── main.ts                        # Client application entry point
├── index.html                     # HTML root template
└── styles.css                     # Global tailwind styles & styles overrides
```

## Getting Started

### Prerequisites

- **Node.js**: `>= 18.0.0`
- **npm**: `>= 9.0.0`

### Installation

Clone the repository and install dependencies:

```bash
npm install
```

### Running Locally

To start the local development server:

```bash
npm start
# or
ng serve
```

The application will be accessible at `http://localhost:4200`.

### Production Build

To compile the application for production:

```bash
npm run build
# or
ng build
```

The build outputs will be generated in the `dist/` directory.

## Backend Integration & Configuration

This project is built with API injection boundaries to swap local mock data with real backend APIs.

- **Environment Variables**: Copy `.env.example` to `.env` and fill in required keys. Note that `.env` is ignored by version control to protect credentials.
- **API Realignment**: For a detailed guide on replacing the mock services with real backend endpoints (including POST stream parsing and configuring the Angular local dev proxy `proxy.conf.json`), please refer to the [INTEGRATION_GUIDE.md](file:///c:/Workspace/PP26/INTEGRATION_GUIDE.md).

## License

This project is licensed under the MIT License.
