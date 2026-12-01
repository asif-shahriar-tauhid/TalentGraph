import bcrypt from "bcryptjs";
import config from "../config";
import { prisma } from "../lib/prisma";

const DEFAULT_SKILLS = [
  // Frontend
  { name: "React", aliases: ["ReactJS", "React.js", "React 18", "React 19"], category: "Frontend" },
  { name: "Next.js", aliases: ["NextJS", "Next"], category: "Frontend" },
  { name: "Vue.js", aliases: ["Vue", "VueJS", "Vue 3"], category: "Frontend" },
  { name: "Angular", aliases: ["AngularJS"], category: "Frontend" },
  { name: "Tailwind CSS", aliases: ["Tailwind", "TailwindCSS"], category: "Frontend" },
  { name: "HTML/CSS", aliases: ["HTML5", "CSS3", "HTML", "CSS"], category: "Frontend" },
  // Languages
  { name: "TypeScript", aliases: ["TS"], category: "Language" },
  { name: "JavaScript", aliases: ["JS", "ECMAScript", "ES6"], category: "Language" },
  { name: "Python", aliases: ["Python 3", "py"], category: "Language" },
  { name: "Go", aliases: ["Golang"], category: "Language" },
  { name: "Java", aliases: ["JDK", "JVM"], category: "Language" },
  { name: "C++", aliases: ["CPP", "C/C++"], category: "Language" },
  { name: "Rust", aliases: ["Rustlang"], category: "Language" },
  { name: "Dart", aliases: ["Dart Lang"], category: "Language" },
  { name: "SQL", aliases: ["Structured Query Language"], category: "Language" },
  // Backend
  { name: "Node.js", aliases: ["NodeJS", "Node"], category: "Backend" },
  { name: "Express", aliases: ["Express.js", "ExpressJS"], category: "Backend" },
  { name: "NestJS", aliases: ["Nest.js", "Nest"], category: "Backend" },
  { name: "Django", aliases: ["Django REST", "DRF"], category: "Backend" },
  { name: "FastAPI", aliases: ["Fast API"], category: "Backend" },
  { name: "Spring Boot", aliases: ["Spring", "SpringBoot"], category: "Backend" },
  { name: "GraphQL", aliases: ["GQL", "Apollo GraphQL"], category: "Backend" },
  { name: "REST API", aliases: ["RESTful API", "REST", "OpenAPI"], category: "Backend" },
  // Database
  { name: "PostgreSQL", aliases: ["Postgres", "pg", "pgvector"], category: "Database" },
  { name: "MongoDB", aliases: ["Mongo", "Mongoose"], category: "Database" },
  { name: "MySQL", aliases: ["MariaDB"], category: "Database" },
  { name: "Prisma", aliases: ["Prisma ORM"], category: "Database" },
  { name: "Redis", aliases: ["Redis Cache"], category: "Database" },
  // Mobile
  { name: "Flutter", aliases: ["Flutter SDK"], category: "Mobile" },
  { name: "React Native", aliases: ["RN", "Expo"], category: "Mobile" },
  // DevOps & Cloud
  { name: "Docker", aliases: ["Containerization", "Dockerfile"], category: "DevOps" },
  { name: "Kubernetes", aliases: ["K8s", "Helm"], category: "DevOps" },
  { name: "AWS", aliases: ["Amazon Web Services", "EC2", "S3", "Lambda"], category: "DevOps" },
  { name: "CI/CD", aliases: ["GitHub Actions", "Jenkins", "GitLab CI"], category: "DevOps" },
  { name: "Linux", aliases: ["Ubuntu", "Bash", "Shell Scripting"], category: "DevOps" },
  // Architecture, Testing & Tooling
  { name: "System Design", aliases: ["Distributed Systems", "Microservices"], category: "Architecture" },
  { name: "Testing", aliases: ["Unit Testing", "Jest", "Vitest", "Playwright", "Cypress"], category: "Testing" },
  { name: "Git", aliases: ["GitHub", "Version Control"], category: "Tooling" },
];

export const seedInitialSkills = async () => {
  try {
    for (const skill of DEFAULT_SKILLS) {
      await prisma.skill.upsert({
        where: { name: skill.name },
        update: {
          aliases: skill.aliases,
          category: skill.category,
        },
        create: skill,
      });
    }
  } catch (error) {
    console.error("Error seeding initial Skill taxonomy:", error);
  }
};

export const seedSuperAdmin = async () => {
  try {
    const existing = await prisma.user.findFirst({
      where: { role: "SYSTEM_ADMIN" },
    });

    if (!existing) {
      const hashedPassword = await bcrypt.hash(
        config.system_admin_password,
        config.bcrypt_salt_rounds,
      );

      await prisma.user.create({
        data: {
          name: config.system_admin_name,
          email: config.system_admin_email,
          password: hashedPassword,
          role: "SYSTEM_ADMIN",
          emailVerified: true,
        },
      });

      console.log("System Admin seeded successfully!");
    }

    await seedInitialSkills();
  } catch (error) {
    console.error("Error seeding System Admin:", error);
  }
};
