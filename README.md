# Buddy AI Agent – Buddy Elder AI

## 👴🤖 About the Project

**Buddy Elder AI** is an AI-powered elderly assistance and educational agent designed to help senior citizens use technology confidently, access useful information, and interact with AI through a simple, accessible interface.

The platform focuses on making technology easier, safer, and more accessible for elderly people through AI-powered conversations, voice interaction, digital learning, and safety assistance.

## 🎯 Project Objectives

- Help elderly people learn digital technology.
- Provide simple and understandable AI responses.
- Support voice-based and text-based interactions.
- Improve digital literacy among senior citizens.
- Provide assistance with smartphones, WhatsApp, email, and internet browsing.
- Promote safety awareness and scam prevention.
- Support caregivers in staying connected with elderly users.
- Create an accessible and user-friendly experience.

## ✨ Features

### 🤖 AI Assistant
- AI-powered conversational assistant.
- Answers user questions in simple language.
- Context-aware conversations.
- Educational and informational assistance.

### 🗣️ Voice Assistance
- Voice input for easy interaction.
- Speech-based communication.
- Designed for users who may have difficulty typing.

### 📚 Digital Learning
- Smartphone basics.
- WhatsApp usage.
- Email basics.
- Internet browsing.
- Online safety.
- Digital literacy lessons.

### 🛡️ Safety & Awareness
- Scam and fraud awareness.
- Suspicious message education.
- Online safety guidance.
- Emergency awareness information.

### 👨‍👩‍👧 Caregiver Support
- Elderly-focused assistance.
- Caregiver connection features.
- User-friendly support experience.

### ♿ Accessibility
- Simple navigation.
- Large and readable text.
- High-contrast design.
- Elder-friendly interface.
- Easy-to-use buttons and controls.

## 🛠️ Technology Stack

- **Frontend:** React, TypeScript, Vite
- **Styling:** Tailwind CSS
- **Backend:** Node.js, Express.js
- **AI:** Google Gemini API
- **Database:** PostgreSQL / Supabase
- **Authentication:** JWT-based authentication
- **Deployment:** Vercel / Render
- **Version Control:** Git & GitHub

## 🏗️ Project Architecture

```text
Elderly User
     │
     ▼
Buddy AI Web Interface
     │
     ├── Text Input
     ├── Voice Input
     └── Accessible UI
     │
     ▼
Backend API (Node.js / Express)
     │
     ├── Authentication
     ├── AI Processing
     ├── Safety Layer
     └── Database Management
     │
     ▼
Google Gemini AI
     │
     ▼
Simple & Helpful Response
     │
     ▼
User / Caregiver Support
```

## 🚀 Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/OM2356/Buddy_Ai_Agent.git
```

### 2. Navigate to the Project

```bash
cd Buddy_Ai_Agent
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a `.env` file in the project root and configure the required variables.

```env
GEMINI_API_KEY=your_gemini_api_key
DATABASE_URL=your_postgresql_connection_string
JWT_SECRET=your_secure_jwt_secret
PORT=3000
```

> Never upload your `.env` file or API keys to GitHub.

### 5. Run the Application

```bash
npm run dev
```

### 6. Build for Production

```bash
npm run build
```

## 🌐 Live Demo

Add your deployed application link here:

**Live Application:** [Buddy Elder AI](https://buddy3103.vercel.app/)

## 📂 Project Structure

```text
Buddy_Ai_Agent/
│
├── client/              # Frontend application
├── server/              # Backend APIs and server logic
├── public/              # Static assets
├── scripts/              # Build and utility scripts
├── .env.example         # Environment variable template
├── package.json         # Project dependencies and scripts
└── README.md            # Project documentation
```

*The directory structure may vary according to the current implementation.*

## 🔒 Security

- Environment variables for sensitive credentials.
- Authentication using secure tokens.
- Protected backend endpoints.
- Database-based persistent storage.
- Safety-focused AI response handling.

## 🎓 Project Purpose

Buddy Elder AI aims to bridge the digital gap for senior citizens by combining artificial intelligence, accessibility, digital education, and user-friendly technology.

The project demonstrates the practical application of AI agents to improve accessibility, digital literacy, and technology adoption among elderly people.

## 👨‍💻 Developer

**Omkar Sathe**

- GitHub: [OM2356](https://github.com/OM2356)
- Project: Buddy Elder AI

---

⭐ If you find this project useful, feel free to explore the repository and contribute to making technology more accessible for senior citizens.
