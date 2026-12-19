const addverbImg = '/assets/portfolio/images/experience/addverb.jpg';
const inmasDrdoImg = '/assets/portfolio/images/experience/inmas-drdo.png';
const rovexaImg = '/assets/portfolio/images/projects/warehouse.svg';
const curevaImg = '/assets/portfolio/images/projects/cureva.png';
const aeronyxImg = '/assets/portfolio/images/projects/aeronyx.png';
const stm32Img = '/assets/portfolio/images/projects/stm32-3d.png';
const acmWebsiteImg = '/assets/portfolio/images/projects/acm-website.png';
const campusImg = '/assets/portfolio/images/about/campus.jpg';
const acmChapterImg = '/assets/portfolio/images/about/acm-chapter.jpg';
const tedxTeamImg = '/assets/portfolio/images/about/tedx-team.jpg';

export type ProjectCategory = 'All' | 'Robotics' | 'Hardware' | 'AI & Systems';

export interface ProfileData {
  readonly name: string;
  readonly handle: string;
  readonly discipline: string;
  readonly location: string;
  readonly email: string;
  readonly headline: string;
  readonly bio: string;
  readonly githubUrl: string;
  readonly linkedinUrl: string;
  readonly xUrl: string;
  readonly cvPath: string;
}

export interface AcademicRecord {
  readonly id: string;
  readonly role: string;
  readonly organization: string;
  readonly organizationUrl: string;
  readonly period: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly description: string;
  readonly detail: string;
}

export interface SkillGroup {
  readonly domain: string;
  readonly items: readonly string[];
}

/**
 * Abstract base domain entity shared by Experience and Project records.
 */
export abstract class PortfolioEntry {
  public readonly id: string;
  public readonly image: string;
  public readonly imageAlt: string;
  public readonly summary: string;
  public readonly abstractText: string;
  public readonly stack: readonly string[];
  public readonly sortDate: number;

  protected constructor(params: {
    id: string;
    image: string;
    imageAlt: string;
    summary: string;
    abstractText: string;
    stack: readonly string[];
    sortDate: number;
  }) {
    this.id = params.id;
    this.image = params.image;
    this.imageAlt = params.imageAlt;
    this.summary = params.summary;
    this.abstractText = params.abstractText;
    this.stack = params.stack;
    this.sortDate = params.sortDate;
  }

  public abstract get detailPath(): string;
  public abstract get displayTitle(): string;
  public abstract get displaySubtitle(): string;
  public abstract get outcomeText(): string;
  public abstract get bulletPoints(): readonly string[];
  public abstract get metaLabels(): readonly string[];
}

/** Concrete domain model representing an industry/research experience record. */
export class ExperienceRecord extends PortfolioEntry {
  public readonly role: string;
  public readonly organization: string;
  public readonly shortOrganization: string;
  public readonly organizationUrl: string;
  public readonly location: string;
  public readonly period: string;
  public readonly snapshotBlurb: string;
  public readonly metricHighlight: string;
  public readonly metricLabel: string;
  public readonly contributions: readonly string[];

  public constructor(params: {
    id: string;
    role: string;
    organization: string;
    shortOrganization?: string;
    organizationUrl: string;
    location: string;
    period: string;
    sortDate: number;
    image: string;
    imageAlt: string;
    summary: string;
    snapshotBlurb: string;
    metricHighlight: string;
    metricLabel: string;
    stack: readonly string[];
    abstractText: string;
    contributions: readonly string[];
  }) {
    super(params);
    this.role = params.role;
    this.organization = params.organization;
    this.shortOrganization = params.shortOrganization ?? params.organization;
    this.organizationUrl = params.organizationUrl;
    this.location = params.location;
    this.period = params.period;
    this.snapshotBlurb = params.snapshotBlurb;
    this.metricHighlight = params.metricHighlight;
    this.metricLabel = params.metricLabel;
    this.contributions = params.contributions;
  }

  public override get detailPath(): string {
    return `/experience/${this.id}`;
  }

  public override get displayTitle(): string {
    return this.role;
  }

  public override get displaySubtitle(): string {
    return this.organization;
  }

  public override get outcomeText(): string {
    return `${this.metricHighlight} · ${this.metricLabel}`;
  }

  public override get bulletPoints(): readonly string[] {
    return this.contributions;
  }

  public override get metaLabels(): readonly string[] {
    return [this.period, this.location];
  }
}

/** Concrete domain model representing a shipped engineering project. */
export class ProjectRecord extends PortfolioEntry {
  public readonly title: string;
  public readonly subtitle: string;
  public readonly category: Exclude<ProjectCategory, 'All'>;
  public readonly dateLabel: string;
  public readonly snapshotBlurb: string;
  public readonly liveUrl?: string;
  public readonly sourceUrl?: string;
  public readonly highlights: readonly string[];
  public readonly outcome: string;

  public constructor(params: {
    id: string;
    title: string;
    subtitle: string;
    category: Exclude<ProjectCategory, 'All'>;
    dateLabel: string;
    sortDate: number;
    image: string;
    imageAlt: string;
    liveUrl?: string;
    sourceUrl?: string;
    stack: readonly string[];
    summary: string;
    snapshotBlurb: string;
    abstractText: string;
    highlights: readonly string[];
    outcome: string;
  }) {
    super(params);
    this.title = params.title;
    this.subtitle = params.subtitle;
    this.category = params.category;
    this.dateLabel = params.dateLabel;
    this.snapshotBlurb = params.snapshotBlurb;
    this.liveUrl = params.liveUrl;
    this.sourceUrl = params.sourceUrl;
    this.highlights = params.highlights;
    this.outcome = params.outcome;
  }

  public override get detailPath(): string {
    return `/projects/${this.id}`;
  }

  public override get displayTitle(): string {
    return this.title;
  }

  public override get displaySubtitle(): string {
    return this.subtitle;
  }

  public override get outcomeText(): string {
    return this.outcome;
  }

  public override get bulletPoints(): readonly string[] {
    return this.highlights;
  }

  public override get metaLabels(): readonly string[] {
    return [this.category, this.dateLabel];
  }
}

/**
 * Encapsulated read-only repository holding all portfolio records and queries.
 */
export class PortfolioRepository {
  public readonly profile: ProfileData = {
    name: 'Sheelendra',
    handle: 'sheelscripts',
    discipline: 'Robotics & Physical AI',
    location: 'New Delhi, India',
    email: 'sheelscripts@gmail.com',
    headline: 'I solder the board and write the API that talks to it.',
    bio: 'I build things that move, sense, and occasionally refuse to listen. From custom STM32 boards in KiCad to ROS\u00a02 navigation stacks and physical AI, I work on software where a bug shows up in the real world.',
    githubUrl: 'https://github.com/sheelscripts',
    linkedinUrl: 'https://linkedin.com/in/sheelscripts',
    xUrl: 'https://x.com/sheelscripts',
    cvPath: '/sheelendra_cv.pdf',
  };

  public readonly categories: readonly ProjectCategory[] = [
    'All',
    'Robotics',
    'Hardware',
    'AI & Systems',
  ];

  private readonly experiences: readonly ExperienceRecord[] = [
    new ExperienceRecord({
      id: 'addverb',
      role: 'Mobile Robotics Trainee',
      organization: 'Addverb Technologies',
      shortOrganization: 'Addverb',
      organizationUrl: 'https://addverb.ai/',
      location: 'Noida, India',
      period: 'Aug – Oct 2026',
      sortDate: 202608,
      image: addverbImg,
      imageAlt: 'Autonomous mobile robots and assembly stations on the Addverb Technologies floor',
      summary:
        'Fixed false LiDAR obstacle alerts on the Zota AMR, corrected trolley-docking drift, and cut software update downloads from 6 GB to 383 MB.',
      snapshotBlurb: 'Traced false LiDAR alarms to reflections from the robot’s own antenna.',
      metricHighlight: '6 GB → 383 MB',
      metricLabel: 'Delta OTA update',
      stack: ['ROS 2', 'Nav2', 'Hokuyo LiDAR', 'AprilTag', 'balenaEngine'],
      abstractText:
        'Worked directly on Zota, an autonomous mobile robot engineered for industrial trolley transport. Addressed perception, control-frame alignment, fleet communication, and production deployment pipelines across live factory hardware.',
      contributions: [
        'Traced recurring false path-blocked faults to specular laser reflections off Zota’s own antenna geometry and adjusted sensor filtering.',
        'Built VPL docking sequences for trolley, charger, and AprilTag alignment; corrected map-frame drift and eliminated collisions during undocking maneuvers.',
        'Tuned dual Hokuyo LiDAR safety zones and dual-mode Nav2 collision polygons covering both hitched and unhitched kinematics.',
        'Onboarded Zota to the Fleet Management System over TCP Comms V2 and engineered balenaEngine delta OTA CI/CD pipelines, reducing a 6 GB full image release to 383 MB (94% less transfer).',
      ],
    }),
    new ExperienceRecord({
      id: 'inmas-drdo',
      role: 'Medical Robotics Trainee',
      organization: 'INMAS, DRDO',
      organizationUrl: 'https://drdo.gov.in/drdo/index.php/en/organisation/about-drdo',
      location: 'New Delhi, India',
      period: 'Jul – Aug 2025',
      sortDate: 202507,
      image: inmasDrdoImg,
      imageAlt: 'Institute of Nuclear Medicine and Allied Sciences building with the DRDO emblem',
      summary:
        'Built a six-joint robotic arm with a real-time Android controller and Bluetooth sensor logging, bringing calibration error below 3%.',
      snapshotBlurb: 'Built a six-joint arm and the Android app that controls it.',
      metricHighlight: '< 3%',
      metricLabel: 'Calibration error',
      stack: ['6-DOF Arm', 'Android', 'BLE', 'IMU', 'Force Sensors'],
      abstractText:
        'At the Institute of Nuclear Medicine and Allied Sciences under India’s Defence Research and Development Organisation (DRDO), designed and validated end-to-end hardware-software integration for an articulated medical manipulator.',
      contributions: [
        'Constructed a six-joint robotic arm prototype paired with a custom Android application for low-latency real-time operator control.',
        'Engineered wireless Bluetooth Low Energy (BLE) telemetry streams carrying IMU orientation, force, and pressure sensor data.',
        'Implemented live data logging and automated anomaly-flagging routines that drove systematic calibration error under 3%.',
        'Completed formal hardware-software integration review and technical validation by a DRDO Scientist F.',
      ],
    }),
  ];

  private readonly projects: readonly ProjectRecord[] = [
    new ProjectRecord({
      id: 'rovexa',
      title: 'Rovexa',
      subtitle: 'Self-Recovering Autonomous Warehouse Navigation',
      category: 'Robotics',
      dateLabel: 'Nov 2026',
      sortDate: 202611,
      image: rovexaImg,
      imageAlt: 'Schematic illustration of a mobile robot rerouting around warehouse shelving corridors',
      sourceUrl: 'https://github.com/sheelscripts/rovexa',
      stack: ['ROS 2 Jazzy', 'Nav2', 'AMCL', 'Gazebo Harmonic', 'URDF'],
      summary:
        'A ROS 2 monitor that detects lost localization, holds the delivery goal, and replans autonomously.',
      snapshotBlurb: 'Mobile robot that finds a new route when it loses its place.',
      abstractText:
        'Full-scale warehouse mobile robots (1.8 m × 1.3 m) often abandon active missions or clip shelving corners when AMCL localization drifts. Rovexa implements a supervisory ROS 2 localization monitor that decouples failure recovery from goal state.',
      highlights: [
        'Eight-direction map-consistency check comparing real-time obstacle geometry against static occupancy grids.',
        'Five-strike debounce filter preventing unnecessary stops from transient occlusions or moving warehouse personnel.',
        'Stateful recovery loop that halts motion, preserves the original delivery goal, executes global relocalization, and resumes navigation through Nav2.',
      ],
      outcome: 'Autonomous goal-retaining recovery in simulated narrow-aisle warehouses.',
    }),
    new ProjectRecord({
      id: 'cureva',
      title: 'Cureva',
      subtitle: 'Multi-Agent Clinical Dictation & RAG Workspace',
      category: 'AI & Systems',
      dateLabel: 'Jun 2026',
      sortDate: 202606,
      image: curevaImg,
      imageAlt: 'Cureva clinical dictation and AI triage workspace interface',
      liveUrl: 'https://cureva-ai.vercel.app',
      sourceUrl: 'https://github.com/sheelscripts/cureva',
      stack: ['LangGraph', 'MCP', 'pgvector', 'BM25', 'Supabase', 'TypeScript', 'ElevenLabs'],
      summary:
        'Doctors dictate in Hindi or Hinglish; eight AI agents turn consultations into grounded clinical notes.',
      snapshotBlurb: 'Doctors dictate in Hindi or Hinglish; Cureva writes the notes.',
      abstractText:
        'Built to reduce documentation overhead in high-volume clinics while maintaining strict guideline grounding and bilingual voice ergonomics across Hindi and code-switched Hinglish consultations.',
      highlights: [
        'Modular LangGraph orchestration spanning eight specialized clinical agents for intake triage, structured notes, prescriptions, and paperwork.',
        'MCP tool registry paired with hybrid retrieval-augmented generation (pgvector dense vectors + BM25 lexical matching) on Supabase.',
        'Prompt evaluation harness, Hindi/Hinglish voice capture via ElevenLabs, automatic model failover, and complete clinical audit logging.',
      ],
      outcome: 'Live multi-role workspace spanning Patient, Doctor, and Admin perspectives.',
    }),
    new ProjectRecord({
      id: 'aeronyx',
      title: 'Aeronyx',
      subtitle: 'Urban Atmospheric Intelligence & Plume Tracing',
      category: 'AI & Systems',
      dateLabel: 'Mar 2026',
      sortDate: 202603,
      image: aeronyxImg,
      imageAlt: 'Aeronyx ward-wise air quality heatmap dashboard covering Delhi municipal zones',
      liveUrl: 'https://aero-nyx.vercel.app',
      sourceUrl: 'https://github.com/sheelscripts/aeronyx',
      stack: ['ESP32', 'Python', 'XGBoost', 'Gaussian Plume', 'Next.js', 'Leaflet'],
      summary:
        'Live ESP32 air-quality telemetry, plume source tracing, and 72-hour forecasts across 250 Delhi wards.',
      snapshotBlurb: 'Live AQI telemetry and 72-hour forecasts across 250 Delhi wards.',
      abstractText:
        'An end-to-end hardware-to-policy atmospheric platform integrating distributed gas and particulate sensors with physics-informed dispersion modeling and machine-learning forecasting.',
      highlights: [
        'Custom ESP32 telemetry nodes sampling PM2.5, CO, NO2, and TVOC with live ingestion to a Next.js geospatial heatmap across 250 wards and 12 zones.',
        'Wind-vector source attribution using Gaussian plume inversion paired with three ML models including a 72-hour AQI forecaster.',
        'Ranked #1 in the AQI category and selected by the Delhi Government for parliamentary discussion on citywide rollout.',
      ],
      outcome: 'Ranked #1 in AQI category; selected for Delhi Government policy review.',
    }),
    new ProjectRecord({
      id: 'stm32',
      title: 'STM32 Controller Board',
      subtitle: 'Custom Two-Layer Embedded PCB Design',
      category: 'Hardware',
      dateLabel: 'Jan 2026',
      sortDate: 202601,
      image: stm32Img,
      imageAlt:
        'Three-dimensional KiCad render of the custom two-layer STM32F103 PCB showing UART, SWD, USB, and I2C headers',
      sourceUrl: 'https://github.com/sheelscripts/STM32',
      stack: ['KiCad', 'STM32F103', 'USB DFU', 'SWD', 'UART', 'I2C'],
      summary:
        'Two-layer STM32F103 board routed in KiCad and signal-verified on the bench with an oscilloscope.',
      snapshotBlurb: 'Two-layer STM32F103 controller board routed in KiCad.',
      abstractText:
        'Designed from schematic capture through Gerber fabrication and bench bring-up to serve as a clean, serviceable controller carrier with USB DFU bootloading and dedicated debugging breakouts.',
      highlights: [
        'Two-layer PCB layout separating power regulation, decoupling capacitors, crystal oscillator routing, and clean ground return paths.',
        'Dedicated breakouts for UART, SWD, I2C, and USB DFU programming with onboard boot-mode slide switch and status LED.',
        'Bench-validated signal integrity between microcontroller clocks and peripheral buses using an oscilloscope.',
      ],
      outcome: 'Verified hardware bring-up with USB DFU bootloader and clean bus waveforms.',
    }),
    new ProjectRecord({
      id: 'acm',
      title: 'ACM Chapter Platform',
      subtitle: 'University Chapter Web Infrastructure & CI/CD',
      category: 'AI & Systems',
      dateLabel: 'Nov 2025',
      sortDate: 202511,
      image: acmWebsiteImg,
      imageAlt:
        'GGSIPU EDC ACM Student Chapter website announcing the ACM Emerging Chapter Award honourable mention',
      liveUrl: 'https://usar.acm.org',
      stack: ['React', 'Next.js', 'GitHub Actions', 'CI/CD', 'TypeScript'],
      summary:
        'Student chapter website and automated release pipeline that cut deployment time by 35%.',
      snapshotBlurb: 'Student chapter website and CI/CD pipeline.',
      abstractText:
        'Designed and shipped a durable digital presence supporting events, officer directories, publications, and automated deployments for the university computing chapter.',
      highlights: [
        'Built responsive, maintainable chapter infrastructure in React and Next.js at usar.acm.org.',
        'Automated testing and release workflows via CI/CD, reducing feature deployment turnaround by 35%.',
        'Supported the chapter’s ACM Emerging Chapter Award (Honourable Mention) recognition at IIT Hyderabad.',
      ],
      outcome: '35% faster releases; ACM Emerging Chapter Award honourable mention.',
    }),
  ];

  private readonly academics: readonly AcademicRecord[] = [
    {
      id: 'academics',
      role: 'B.Tech in Automation & Robotics',
      organization: 'GGSIPU East Delhi Campus (USARD)',
      organizationUrl: 'https://sites.google.com/view/ggsipuedc',
      period: 'Aug 2023 – 2027',
      image: campusImg,
      imageAlt: 'Architectural aerial view of Guru Gobind Singh Indraprastha University East Delhi Campus',
      description:
        'University School of Artificial Intelligence, Robotics & Digital Technologies (formerly USAR). Focused on ROS navigation, computer vision, mechatronics, and embedded systems.',
      detail: 'ROS · Computer Vision · ML · Mechatronics · IoT',
    },
    {
      id: 'acm-chapter',
      role: 'Vice Chair & Developer',
      organization: 'GGSIPU EDC ACM Student Chapter',
      organizationUrl: 'https://usar.acm.org',
      period: 'Oct 2025 – 2026',
      image: acmChapterImg,
      imageAlt: 'GGSIPU EDC ACM Student Chapter members holding their award recognition at IIT Hyderabad',
      description:
        'Built usar.acm.org and automated releases, cutting deployment time by 35%. The chapter earned an honourable mention for the ACM Emerging Chapter Award at IIT Hyderabad.',
      detail: 'ACM Emerging Chapter Award (Honourable Mention) · IIT Hyderabad',
    },
    {
      id: 'tedx',
      role: 'Founding Licensee & Organizer',
      organization: 'TEDx GGSIPU EDC',
      organizationUrl: 'https://www.ted.com/tedx/events/59774',
      period: 'Sep 2024 – 2025',
      image: tedxTeamImg,
      imageAlt: 'TEDx GGSIPU EDC founding organizing team gathered at Daastan',
      description:
        'Secured the official TEDx licence from scratch, built the organizing team, and led Daastan, the campus’s first-ever TEDx event. Coordinated speaker curation, licensing compliance, stage operations, and logistics for 11 speakers and 450+ attendees.',
      detail: '450+ attendees · 11 speakers · Licensing & operations',
    },
  ];

  private readonly skillGroups: readonly SkillGroup[] = [
    {
      domain: 'Robotics & Simulation',
      items: ['ROS 2 (Jazzy)', 'Nav2', 'SLAM', 'AMCL', 'Gazebo Harmonic', 'URDF', 'Sensor Fusion'],
    },
    {
      domain: 'Embedded & Hardware',
      items: ['STM32', 'ESP32', 'KiCad PCB', 'BLE', 'UART / I2C / SWD', 'USB DFU', 'Oscilloscope Bring-Up'],
    },
    {
      domain: 'Sensors & Perception',
      items: ['Hokuyo LiDAR', 'IMU', 'AprilTag', 'Localization Recovery', 'Computer Vision'],
    },
    {
      domain: 'Programming & Systems',
      items: ['Python', 'C / C++', 'TypeScript', 'Linux', 'Docker', 'balenaEngine', 'GitHub Actions'],
    },
    {
      domain: 'AI, ML & Web',
      items: [
        'LangGraph',
        'MCP',
        'RAG (pgvector, BM25)',
        'XGBoost',
        'TensorFlow',
        'scikit-learn',
        'React',
        'Next.js',
        'FastAPI',
        'Supabase',
      ],
    },
  ];

  public getExperiences(): readonly ExperienceRecord[] {
    return this.experiences;
  }

  public getProjects(category: ProjectCategory = 'All'): readonly ProjectRecord[] {
    const filtered =
      category === 'All'
        ? this.projects
        : this.projects.filter((project) => project.category === category);

    return [...filtered].sort((a, b) => b.sortDate - a.sortDate);
  }

  public getAcademicEntry(): AcademicRecord {
    return this.academics[0];
  }

  public getOffTheBenchEntries(): readonly AcademicRecord[] {
    return this.academics.slice(1);
  }

  public getSkillGroups(): readonly SkillGroup[] {
    return this.skillGroups;
  }

  public getAllImagePaths(): readonly string[] {
    const urls = new Set<string>();

    for (const item of this.experiences) {
      urls.add(item.image);
    }

    for (const item of this.projects) {
      urls.add(item.image);
    }

    for (const item of this.academics) {
      urls.add(item.image);
    }

    return [...urls];
  }

  public findByPath(path: string): PortfolioEntry | null {
    if (path.startsWith('/experience/')) {
      const id = path.slice('/experience/'.length);
      return this.experiences.find((item) => item.id === id) ?? null;
    }

    if (path.startsWith('/projects/')) {
      const id = path.slice('/projects/'.length);
      return this.projects.find((item) => item.id === id) ?? null;
    }

    return null;
  }

  public getNextEntry(entry: PortfolioEntry): PortfolioEntry | null {
    const list: readonly PortfolioEntry[] =
      entry instanceof ProjectRecord ? this.projects : this.experiences;

    if (list.length <= 1) {
      return null;
    }

    const index = list.findIndex((item) => item.id === entry.id);
    return list[(index + 1) % list.length];
  }
}
