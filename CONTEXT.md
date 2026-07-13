# Project Context - ITU AI Platform Frontend

This document provides a high-level architectural overview, business module description, and development workflow summary for the ITU AI Platform frontend. It serves as the primary entry point for new developers and AI agents to quickly understand the project structure and data flows.

---

## 1. Project Overview & Architecture

The **ITU AI Platform Frontend** is a modern, responsive web application built using **Angular 18 (Standalone Components, Signals, and Standalone Routing)**. 

### Key Technical Specs:
- **Core Framework**: Angular 18 (fully decoupled from old NgModule styles).
- **Styling**: Tailwind CSS + Custom CSS (for fluid clamp sizing and custom shadow presets).
- **Design Tokens & Fonts**: Uses custom colors (e.g., `itu-navy`, `itu-blue`, `itu-mid`) and targets the **Gibson** typography.
- **UI Components**: Integrates elements from IBM Carbon Components Angular.

---

## 2. Directory Layout & Key Entrypoints

```text
src/
├── app/
│   ├── components/
│   │   ├── app-shell/            # Root shell layout with responsive sidebar & mobile header
│   │   ├── sidebar/              # Navigation bar + Feedback panel
│   │   ├── pages/                # Page route components
│   │   │   ├── chat-landing/     # Chat start portal
│   │   │   ├── chat-conversation/# Live chat room with streaming view
│   │   │   ├── translate/        # File translation dashboard
│   │   │   ├── editing-tool/     # Text editing workspace
│   │   │   ├── pp-documents-agent/# Policy documents assistant bot
│   │   │   ├── disclaimer/       # Disclaimer shell (delegates to Error Page)
│   │   │   └── error-page/       # Standalone 404/Error view (Unplug design)
│   │   └── ui/                   # Shared UI primitives (File badges, icons)
│   ├── models/                   # TypeScript interfaces (ChatSession, Message, StreamResponse)
│   ├── services/
│   │   ├── chat-api.service.ts   # Abstract API boundary for chat operations
│   │   ├── chat-mock.service.ts  # In-memory streaming mock service (SSE simulator)
│   │   └── notification.service.ts# Global notification/toast dispatcher
│   ├── app.component.ts          # Main bootstrap component
│   └── app.routes.ts             # Application routing mapping
```

---

## 3. Core Page Modules & Business Logic

1. **AI Agent (Chat Workspace)**:
   - **Route**: `/ai-agent` & `/ai-agent/chat/:sessionId`
   - **Logic**: Handles user chat sessions. The conversation window supports streaming responses (simulated word-by-word SSE) with auto-resizing textareas and auto scroll-to-bottom behaviors.
2. **Translate Workspace**:
   - **Route**: `/translate`
   - **Logic**: A file translation workspace featuring a drag-and-drop dropzone, a 3-state upload state machine (Empty -> Parallel uploading progress indicators -> Ready-to-download translated cards), and settings to toggle Translation Engines.
3. **Editing Tool**:
   - **Route**: `/editing-tool`
   - **Logic**: A document editing workspace with controls to configure analysis depth, output languages, and custom editing instructions.
4. **PP Documents Agent**:
   - **Route**: `/pp-documents-agent`
   - **Logic**: Specialized conversational assistant focusing on policy documents with custom question templates.
5. **Wildcard & Error Boundary**:
   - **Route**: `/disclaimer` & `**`
   - **Logic**: Renders the standalone `ErrorPageComponent` depicting an offline "Unplug" state, positioned responsively for desktop (percentage offsets) and mobile (centered layout).

---

## 4. Data Flow & Backend Integration Boundary

The frontend is strictly decoupled from the concrete backend data fetching implementations:
- **`ChatApiService` (Abstract)**: Acts as the data boundary for all chat features. View components inject this token.
- **`ChatMockService` (Development Mock)**: Currently active in the dependency injection container. Persists chat data in-memory and simulates streaming chunk responses.
- **`RightSidebarService` (Shared State)**: Manages cross-component communication between `AppShell` and routed children to coordinate mobile sidebar toggle actions.
- **Backend Integration**: 
  - Backend developers can swap the mock service with a real HTTP service (implementing `ChatApiService` using GET-based `EventSource` or POST-based `fetch` + `ReadableStream` readers) as detailed in `INTEGRATION_GUIDE.md`.
  - Development proxy config (`proxy.conf.json`) is supported to bypass CORS by routing `/api/*` to the local backend.

---

## 5. Key Layout & Positioning Specifications

To maintain layout integrity across various devices and browser scales, the following specs are implemented:

### A. Wildcard Error Page (`ErrorPageComponent`)
- **Desktop Sizing (`min-width: 769px`)**: 
  - Centered vertically, with the container's center line positioned at `61%` from the right edge of the viewport (accounting for the `23.8%` wide sidebar).
  - Calculated formula: `38.875rem (icon right offset) + (5.68rem icon width / 2) = 41.715rem` center offset on reference `1440px` screen.
  - Implemented via: `right: 61%; transform: translate(50%, -50%); top: 50%;`.
- **Mobile Sizing (`max-width: 768px`)**: 
  - Centers horizontally (`left: 50%; transform: translate(-50%, -50%); right: auto;`).
  - Limits container width to `22rem` with smaller font and icon sizes.

### B. Workspace Width (`EditingToolComponent`)
- **Width Rule**: `width: min(100%, 43.125rem);` inside `.editing-tool__workspace`.
- **Why `43.125rem`?**: Scaled up by `1.25` from original `34.5rem` to ensure that under standard `100%` browser zoom, the workspace occupies the same relative screen width and proportion as it does under `125%` zoom.

### C. Mobile Settings/History Drawers (`EditingTool` & `Translate`)
- **Drawer Behavior**: On viewports `<= 768px`, the right side panel is pulled out of the layout flow (`position: fixed`) and hidden off-screen (`transform: translateX(100%)`).
- **Toggle Action**: The header button (`open-panel--right.svg`) in `AppShell` triggers the shared `RightSidebarService` to slide the panel in (`translateX(0)`), matching the drawer animation and visual design (blur backdrop, glassmorphism card style) of the left navigation sidebar.
- **Auto-dismiss**: Swiping or clicking the main workspace area automatically retracts the active drawer.

---

## 6. Development & Run Commands

### Prerequisites
- Node.js `>= 18.0.0`
- npm `>= 9.0.0`

### Commands
- **Install Dependencies**: `npm install`
- **Start Local Server**: `npm start` (Runs on `http://localhost:4200`)
- **Production Build**: `npm run build` (Outputs compile assets to `dist/`)
- **Environment Setup**: Copy `.env.example` to `.env` (stores environment configurations locally).

For complete API integration, proxy configurations, and streaming response alignment guidelines, refer to the **[INTEGRATION_GUIDE.md](file:///c:/Workspace/PP26/INTEGRATION_GUIDE.md)**.
