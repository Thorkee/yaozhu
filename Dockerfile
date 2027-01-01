FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY public ./public
RUN mkdir /data && chown node:node /data
USER node
# Inside a container the app cannot know which address phones can reach. See PHONES_URL in the README.
ENV HOST=0.0.0.0 DATA_FILE=/data/yaozhu.json PHONES_URL=
VOLUME /data
EXPOSE 4780
CMD ["node", "server/index.js"]
