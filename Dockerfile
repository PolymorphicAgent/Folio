# Folio and its feedback service (stage 8 part 3b): the downloader's shape, with Node instead of Python.
# Build context: this folder, holding this Dockerfile, feedback.js (the repository's server/feedback.js) and folio.html.
FROM node:22-slim
WORKDIR /app
EXPOSE 8080 8081
COPY feedback.js .
RUN mkdir site data && chown 1000:1000 data
COPY folio.html site
ENV SITE_DIR=/app/site DATA_DIR=/app/data
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "feedback.js"]
