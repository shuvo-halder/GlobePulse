# Multi-stage Dockerfile for GlobePulse React SPA Frontend

# Stage 1: Build stage
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package management files
COPY package*.json ./

# Install dependencies cleanly
RUN npm ci

# Copy full application source
COPY . .

# Build production static bundle (dist/)
RUN npm run build

# Stage 2: Production Nginx web server
FROM nginx:alpine

# Copy built SPA static assets
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy custom Nginx configuration preserving SPA routing and /health endpoint
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
