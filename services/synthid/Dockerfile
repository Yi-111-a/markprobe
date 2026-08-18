FROM python:3.12-slim
WORKDIR /app
COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install --no-cache-dir ".[synthid]"
ENV MARKPROBE_SYNTHID_HOST=0.0.0.0
EXPOSE 8127
CMD ["markprobe-synthid"]
