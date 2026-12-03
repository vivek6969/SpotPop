FROM node:22-slim

# Create non-root user and group
RUN groupadd -r nodejs && useradd -r -g nodejs -m nodejs

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci

# Copy application source and build frontend
COPY . .
RUN npm run build

# Pre-create writable runtime directories with non-root ownership
RUN mkdir -p /app/uploads/images /app/uploads/audio /app/backups /data \
  && chown -R nodejs:nodejs /app/uploads /app/backups /data \
  && if [ -f /app/server-db.json ]; then chown nodejs:nodejs /app/server-db.json; fi

USER nodejs

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "start"]
