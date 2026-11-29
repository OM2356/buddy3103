# 🤖 Buddy Elder AI – AI-Powered Elderly Assistance Agent

> An intelligent AI companion designed to help senior citizens learn technology, access information, and use digital services with confidence.

<p align="center">
  <a href="https://buddy3103.vercel.app/">
    <strong>🌐 Live Demo – Buddy Elder AI</strong>
  </a>
</p>

---

## 📌 About the Project

**Buddy Elder AI** is an AI-powered elderly assistance platform developed to make technology easier, safer, and more accessible for senior citizens.

The project focuses on providing a friendly AI companion that can answer questions in simple language, assist with digital learning, and help elderly users navigate everyday technology.

Buddy aims to reduce the digital divide between generations by combining Artificial Intelligence, accessibility-focused design, conversational assistance, and digital education in a single platform.

## 🎯 Problem Statement

Many elderly people face difficulties using modern digital technology, including smartphones, online services, messaging applications, email, and internet platforms.

Common challenges include:

- Difficulty understanding complex technology.
- Lack of confidence while using digital applications.
- Difficulty navigating smartphones and websites.
- Exposure to online scams and digital fraud.
- Limited access to simple and understandable digital education.
- Difficulty interacting with traditional applications.

Buddy Elder AI aims to address these challenges through a simple, AI-powered, and elderly-friendly assistance platform.

## 💡 Our Solution

Buddy Elder AI provides a conversational AI assistant designed to make technology easier to understand and use.

Users can interact with Buddy to ask questions, learn digital skills, understand technology, and receive helpful guidance through a simplified experience.

The platform is designed with accessibility and ease of use as its primary goals.

## ✨ Key Features

### 🤖 AI-Powered Assistant
- Conversational AI assistance.
- Natural-language question answering.
- Easy-to-understand explanations.
- Helpful guidance for everyday questions.
- AI-powered educational support.

### 👴 Elder-Friendly Interface
- Simple and clear user interface.
- Easy navigation.
- Readable content.
- Accessibility-focused experience.
- Designed for elderly users with different levels of digital literacy.

### 📚 Digital Literacy & Learning
- Smartphone usage guidance.
- Internet and web browsing assistance.
- Email learning.
- WhatsApp usage guidance.
- Digital technology education.
- Step-by-step explanations.

### 🛡️ Digital Safety Awareness
- Online scam awareness.
- Fraud prevention education.
- Safe internet usage guidance.
- Awareness about suspicious messages and links.

### 🗣️ Natural Interaction
- Conversational interface.
- Easy communication with the AI assistant.
- Designed to reduce the complexity of traditional digital interactions.

### 👨‍👩‍👧 Elderly Support
- Assistance with everyday technology-related challenges.
- Support for learning new digital skills.
- Promotes confidence and independence when using technology.

---

## 🏗️ System Architecture

```text
              👴 Elderly User
                     │
                     ▼
          ┌──────────────────────┐
          │  Buddy Elder AI Web  │
          │   User Interface     │
          └──────────┬───────────┘
                     │
                     ▼
          ┌──────────────────────┐
          │   Backend API Server │
          │   Node.js + Express  │
          └──────────┬───────────┘
                     │
          ┌──────────┴───────────┐
          │                      │
          ▼                      ▼
 ┌─────────────────┐   ┌──────────────────┐
 │   Gemini AI     │   │   PostgreSQL     │
 │ AI Processing   │   │   Supabase DB    │
 └────────┬────────┘   └──────────────────┘
          │
          ▼
 ┌──────────────────────────┐
 │ Simple & Helpful Answers│
 │  for Elderly Users      │
 └──────────────────────────┘
```

## 🛠️ Technology Stack

| Category | Technology |
|---|---|
| Frontend | React |
| Programming Language | TypeScript |
| Frontend Build Tool | Vite |
| Styling | Tailwind CSS |
| Backend | Node.js |
| Backend Framework | Express.js |
| AI Model | Google Gemini |
| Database | PostgreSQL |
| Database Platform | Supabase |
| Authentication | JWT |
| Frontend Deployment | Vercel |
| Backend Deployment | Render |
| Version Control | Git & GitHub |

## 🌐 Live Application

| Component | Link |
|---|---|
| Live Application | [buddy3103.vercel.app](https://buddy3103.vercel.app/) |
| GitHub Repository | [OM2356/buddy3103](https://github.com/OM2356/buddy3103) |

## 🚀 Getting Started

Follow these steps to run the project locally.

### Prerequisites

Install the following:

- Node.js
- npm
- Git
- Google Gemini API key
- PostgreSQL database

### 1. Clone the Repository

```bash
git clone https://github.com/OM2356/buddy3103.git
```

### 2. Navigate to the Project Directory

```bash
cd buddy3103
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a `.env` file in the project's root directory.

Configure the environment variables required by your application:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=your_gemini_model
GEMINI_FALLBACK_MODEL=your_fallback_model

DATABASE_URL=your_postgresql_connection_string

JWT_SECRET=your_secure_jwt_secret
ADMIN_PASSCODE=your_admin_passcode

ALLOWED_ORIGINS=your_allowed_origins
BUDDY_MESSAGING_NUMBER=your_messaging_number

VITE_API_BASE_URL=your_backend_api_url
```

> **Security:** Never commit your `.env` file, database credentials, JWT secrets, or API keys to GitHub.

### 5. Run the Development Server

```bash
npm run dev
```

### 6. Build the Application

```bash
npm run build
```

### 7. Start the Production Server

```bash
npm start
```

---

## ☁️ Deployment

Buddy Elder AI uses a deployment architecture designed to separate the frontend and backend services.

### Frontend – Vercel

The frontend is deployed on Vercel.

Live URL:

https://buddy3103.vercel.app/

### Backend – Render

The backend service is configured for deployment using Render.

Deployment includes:

- Node.js runtime.
- Backend API service.
- Environment variable configuration.
- Production server execution.

### Database – Supabase

Supabase PostgreSQL is used for database infrastructure and persistent storage.

Database responsibilities include supporting application data and backend persistence.

---

## 🔐 Security & Reliability

The project is designed to use:

- Environment variables for sensitive configuration.
- JWT-based authentication.
- Backend API architecture.
- PostgreSQL database storage.
- AI API credentials managed through server-side configuration.
- Secure handling of application credentials.

Sensitive credentials should never be exposed in frontend code or public repositories.

---

## 🎓 Project Objectives

- Develop an AI agent for elderly assistance.
- Make digital technology easier for senior citizens.
- Improve digital literacy.
- Promote safe internet usage.
- Provide AI-powered educational support.
- Develop an accessible user experience.
- Demonstrate full-stack web development.
- Integrate AI APIs with a backend application.
- Implement database-backed application architecture.
- Deploy a full-stack AI application to cloud platforms.

---

## 🔮 Future Enhancements

- Voice-first AI interaction.
- Marathi, Hindi, and English language support.
- Personalized learning paths for elderly users.
- Caregiver dashboard.
- Elderly user profiles.
- Daily check-ins.
- Advanced scam detection and safety assistance.
- Educational knowledge base with RAG.
- Improved accessibility features.
- Mobile-friendly and mobile application support.

---

## 👨‍💻 Developer

**Omkar Sathe**

Computer Science Student | Software Developer | AI & ML Enthusiast

- GitHub: [OM2356](https://github.com/OM2356)
- Repository: [Buddy Elder AI](https://github.com/OM2356/buddy3103)
- Live Project: [Buddy Elder AI](https://buddy3103.vercel.app/)

---

## 🌟 Project Vision

> Our vision is to make technology accessible, understandable, and safer for every elderly person through intelligent AI assistance, digital education, and inclusive design.

**Buddy Elder AI – Your friendly digital companion.**

