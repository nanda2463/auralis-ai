FROM node:20-slim

# Install Python 3 + OpenCV dependencies for temporal facial analysis
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-pip libglib2.0-0 libgl1 \
    && rm -rf /var/lib/apt/lists/* \
    && pip3 install --no-cache-dir --break-system-packages numpy opencv-python-headless

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 5000
ENV NODE_ENV=production
CMD ["node", "dist/src/server.js"]
