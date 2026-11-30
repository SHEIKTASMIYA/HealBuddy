# Stage 1: Build the React + Vite application
FROM node:20-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Build-time env vars with safe placeholder defaults.
# When running without a .env file, these placeholders allow the Vite build to
# succeed and the UI to load. Backend-dependent features (auth, database, push
# notifications) will show appropriate error states without real credentials.
ARG VITE_SUPABASE_URL=https://placeholder.supabase.co
ARG VITE_SUPABASE_PUBLISHABLE_KEY=placeholder-key-not-configured
ARG VITE_SUPABASE_ANON_KEY=placeholder-key-not-configured
ARG VITE_VAPID_PUBLIC_KEY=placeholder-vapid-key

ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
ENV VITE_VAPID_PUBLIC_KEY=$VITE_VAPID_PUBLIC_KEY

RUN npm run build

# Stage 2: Serve the production build with Nginx
FROM nginx:alpine

# Remove the default Nginx config and replace with our SPA-aware config.
# Without this, any React Router path that is not "/" returns a 404.
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
