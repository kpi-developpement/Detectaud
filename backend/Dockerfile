FROM maven:3.9-eclipse-temurin-21 AS builder
WORKDIR /build
COPY maven-settings.xml .
COPY pom.xml .
RUN mvn -s maven-settings.xml dependency:go-offline -B
COPY src ./src
RUN mvn -s maven-settings.xml clean package -DskipTests -B -q

FROM eclipse-temurin:21-jre
WORKDIR /app
RUN mkdir -p /app/data/audio-cache /app/data/nas-mirror/audio_mails
COPY --from=builder /build/target/detectaud-backend-1.0.0.jar /app/app.jar
EXPOSE 2344
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
