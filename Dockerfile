# Alternative to Render's native Node runtime: works on Fly.io, Railway, Koyeb, any VPS.
FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3001
EXPOSE 3001
CMD ["npm", "start"]
