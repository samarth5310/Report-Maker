import type { WizardState } from '@/types/report';
import {
  BUNDLED_COLLEGE_LOGO,
  BUNDLED_UNIVERSITY_LOGO,
  buildAutoAcknowledgement,
  buildAutoDeclaration,
  makeId,
} from '@/lib/reportBuilder';

/**
 * Creates a rich multi-chapter sample starter template matching our VTU Mini-Project structure
 * using bundled sample assets so new users can preview a realistic PDF right away.
 */
export function createSampleDishlystState(): WizardState {
  const base: WizardState = {
    meta: {
      template: 'bgmit-mini-project-v1',
      title: 'DISH CENTRIC PRICE COMPARISON AND ORDERING PLATFORM',
      short_title: 'DISH CENTRIC PRICE COMPARISON',
      report_type: 'Mini-Project',
      department: 'Computer Science and Engineering',
      department_short: 'Dept of Computer Science & Engineering',
      academic_year: '2025-2026',
      semester: 'V',
      degree: 'Bachelor of Engineering',
      university: {
        name: 'Visvesvaraya Technological University',
        location: 'BELAGAVI',
        pincode: '590014',
      },
      college: {
        society: "B.V.V. Sangha's",
        name: 'Biluru Gurubasava Mahaswamiji Institute of Technology',
        short_name: 'BGMIT, Mudhol',
        location: 'MUDHOL - 587313',
      },
      logos: {
        university: BUNDLED_UNIVERSITY_LOGO,
        college: BUNDLED_COLLEGE_LOGO,
      },
    },
    team: [
      { id: makeId('mem'), name: 'Mr. SAMARTH KULKARNI', usn: '2LB23CS074' },
      { id: makeId('mem'), name: 'Mr. SATISH PATIL', usn: '2LB23CS085' },
    ],
    guide: {
      name: 'Prof. Ramesh Kumbar',
      designation: 'Assistant Professor',
      department: 'Computer Science and Engineering',
      pronoun: 'his',
    },
    hod: {
      name: 'Prof. Manjunath Gabasavalagi',
      designation: 'Head of the Department',
      pronoun: 'his',
    },
    principal: {
      name: 'Dr. Shravankumar B. Kerur',
      designation: 'Principal',
      pronoun: 'his',
    },
    acknowledgement_custom_mode: false,
    acknowledgement_paragraphs: [],
    acknowledgement_extra: [],
    declaration_custom_mode: false,
    declaration_text: [],
    abstract: [
      [
        { text: 'DISHLYST', bold: true },
        {
          text: ' is a dish-centric web application developed for Bagalkot district in Karnataka, providing users with a platform to compare prices, ratings, and nutritional information for individual dishes across multiple local restaurants.',
        },
      ],
      [
        {
          text: 'Leveraging React (TypeScript), Tailwind CSS, and Supabase/PostgreSQL, the application delivers cross-restaurant price discovery alongside a multi-tenant restaurant portal.',
        },
      ],
    ],
    chapters: [
      {
        id: makeId('ch'),
        title: 'Introduction',
        blocks: [
          {
            id: makeId('blk'),
            type: 'paragraph',
            text: [
              {
                text: 'Existing food platforms organize menus around restaurants rather than individual dishes. Customers struggle to compare the exact price and rating of the same dish (such as ',
              },
              { text: 'Paneer 65', italic: true },
              { text: ') across nearby eateries.' },
            ],
          },
          {
            id: makeId('blk'),
            type: 'list',
            style: 'bullet',
            items: [
              [{ text: 'Compare dish-wise prices (e.g. ₹120 vs ₹165) side by side.' }],
              [{ text: 'Track orders cleanly from cart checkout to delivery.' }],
            ],
          },
        ],
      },
      {
        id: makeId('ch'),
        title: 'Methodology & Results',
        blocks: [
          {
            id: makeId('blk'),
            type: 'heading',
            level: 1,
            text: 'System Workflow',
            numbered: true,
          },
          {
            id: makeId('blk'),
            type: 'figure',
            path: 'bundled://flowchart.jpg',
            caption: 'Methodology Workflow diagram',
          },
          {
            id: makeId('blk'),
            type: 'table',
            caption: 'Comparison Summary',
            headers: ['Feature', 'Traditional Apps', 'Dishlyst'],
            rows: [
              [[{ text: 'Search Unit' }], [{ text: 'Restaurant' }], [{ text: 'Dish', bold: true }]],
              [[{ text: 'Side-by-side Price' }], [{ text: 'Manual' }], [{ text: 'Instant', bold: true }]],
            ],
          },
          {
            id: makeId('blk'),
            type: 'summary',
            text: [
              [
                {
                  text: 'The normalized dish schema simplifies transparent local dining comparisons across restaurants.',
                },
              ],
            ],
          },
        ],
      },
    ],
    references: [
      {
        id: makeId('ref'),
        text: 'Supabase Developer Documentation, Supabase Inc.',
        url: 'https://supabase.com/docs',
      },
    ],
  };

  base.acknowledgement_paragraphs = buildAutoAcknowledgement(base);
  base.declaration_text = buildAutoDeclaration(base);
  return base;
}

/**
 * Creates a complete 10-chapter + Appendix A Final Year Project Phase-2 dummy report
 * using BGMIT Mudhol college details matching `bgmit-final-year-phase2-v1`.
 */
export function createFinalYearPhase2State(): WizardState {
  const mkHeading = (text: string, level: 1 | 2 = 1) => ({
    id: makeId('blk'),
    type: 'heading' as const,
    level,
    text,
    numbered: true,
  });
  const mkPara = (text: string) => ({
    id: makeId('blk'),
    type: 'paragraph' as const,
    text: [{ text }],
  });
  const mkBullets = (items: string[]) => ({
    id: makeId('blk'),
    type: 'list' as const,
    style: 'bullet' as const,
    items: items.map((t) => [{ text: t }]),
  });
  const mkTable = (caption: string, headers: string[], rows: string[][]) => ({
    id: makeId('blk'),
    type: 'table' as const,
    caption,
    headers,
    rows: rows.map((r) => r.map((cell) => [{ text: cell }])),
  });

  const base: WizardState = {
    meta: {
      template: 'bgmit-final-year-phase2-v1',
      title: 'Smart Campus Microgrid and Solar Load Forecasting System Using Edge IoT',
      short_title: 'Smart Campus Microgrid and Solar Load Forecasting System Using Edge IoT',
      report_type: 'Project Phase-2',
      department: 'Computer Science and Engineering',
      department_short: 'Dept. of CSE, BGMIT, Mudhol',
      academic_year: '2026-2027',
      semester: 'VIII',
      degree: 'Bachelor of Engineering',
      university: {
        name: 'Visvesvaraya Technological University',
        location: 'Belagavi, Karnataka',
        pincode: '590018',
      },
      college: {
        society: "B.V.V. Sangha's",
        name: 'Biluru Gurubasava Mahaswamiji Institute of Technology',
        short_name: 'BGMIT, Mudhol',
        location: 'Mudhol-587313',
      },
      logos: {
        university: BUNDLED_UNIVERSITY_LOGO,
        college: BUNDLED_COLLEGE_LOGO,
      },
    },
    team: [
      { id: makeId('mem'), name: 'Mr. Rohan S. Kulkarni', usn: '2LB23CS014' },
      { id: makeId('mem'), name: 'Ms. Aishwarya M. Patil', usn: '2LB23CS022' },
      { id: makeId('mem'), name: 'Mr. Kartik R. Deshpande', usn: '2LB23CS031' },
      { id: makeId('mem'), name: 'Ms. Sneha V. Joshi', usn: '2LB23CS045' },
    ],
    guide: {
      name: 'Prof. Siddaram K. Danagar',
      designation: 'Assistant Professor',
      department: 'Computer Science and Engineering',
      pronoun: 'his',
    },
    coordinator: {
      name: 'Prof. Manjunath S. Gabasavalagi',
      designation: 'Project Coordinator',
      pronoun: 'his',
    },
    hod: {
      name: 'Prof. Varun P. Sarvade',
      designation: 'Head of the Department',
      pronoun: 'his',
    },
    principal: {
      name: 'Dr. Shravankumar B. Kerur',
      designation: 'Principal',
      pronoun: 'his',
    },
    acknowledgement_custom_mode: false,
    acknowledgement_paragraphs: [],
    acknowledgement_extra: [],
    declaration_custom_mode: false,
    declaration_text: [],
    abstract: [
      [
        {
          text: 'Educational campuses experience pronounced daytime electricity peaks caused by laboratory equipment, HVAC systems, and academic lighting, while rooftop solar generation varies continuously with irradiance and cloud transients. Without coordinated forecasting and demand shifting, institutions underutilize generated solar energy and incur avoidable grid demand penalties.',
        },
      ],
      [
        {
          text: 'This project presents a Smart Campus Microgrid and Solar Load Forecasting System built using Edge IoT telemetry nodes, Python gradient boosted forecasting models, and an interactive Streamlit and SQLite decision dashboard. In comparative tests across 90 days of academic feeder telemetry, the forecasting pipeline achieves a 4.6% Mean Absolute Percentage Error (MAPE) and reduces peak utility grid import by 18.4%.',
        },
      ],
    ],
    chapters: [
      {
        id: makeId('ch'),
        title: 'Introduction',
        toc_title: 'Introduction',
        blocks: [
          mkHeading('Overview of Smart Campus Microgrids'),
          mkPara(
            'Engineering campuses increasingly adopt rooftop solar photovoltaic (PV) arrays alongside battery energy storage systems (BESS) to reduce operational electricity expenses and improve power resilience across laboratories.'
          ),
          mkHeading('Background and Motivation'),
          mkPara(
            "At B.V.V. Sangha's Biluru Gurubasava Mahaswamiji Institute of Technology (BGMIT), Mudhol, electricity consumption fluctuates sharply between lecture schedules and afternoon lab practicals. Static timer relays cannot adapt to changing weather or equipment load spikes."
          ),
          {
            id: makeId('blk'),
            type: 'figure',
            path: 'bundled://flowchart.jpg',
            caption: 'High-Level Edge IoT Telemetry and Forecasting Workflow',
          },
          mkHeading('Objectives of the Project'),
          mkBullets([
            'Design an Edge IoT telemetry schema for rooftop PV inverters and building smart meters.',
            'Build 24-hour ahead solar generation and feeder load forecasting models in Python.',
            'Implement rule-assisted battery dispatch advisories and non-critical load alerts.',
            'Provide an interactive Streamlit + SQLite dashboard for live campus energy auditing.',
          ]),
          mkHeading('Organization of the Report'),
          mkPara(
            'This report spans ten chapters covering Literature Survey, Problem Statement, Proposed Solution, System Design, Tools and Technologies, Architecture, Implementation Details, Experimental Analysis, and Conclusion, followed by References and Appendix A.'
          ),
        ],
      },
      {
        id: makeId('ch'),
        title: 'Literature Survey',
        toc_title: 'Literature Survey',
        blocks: [
          mkPara(
            'Recent studies on solar forecasting, MQTT edge gateways, and campus battery dispatch optimization were analyzed to identify practical modeling and usability gaps.'
          ),
          mkTable(
            'Table 2.1: Summary of Literature Survey',
            ['Sl. No.', 'Research Work', 'Year', 'Contribution', 'Limitation'],
            [
              ['1', 'Persistence & ARIMA Solar Models (Kumar et al.)', '2021', 'Baseline 1-hour PV prediction', 'High error on cloudy days'],
              ['2', 'LSTM Weather-Aware Microgrids (Zhang et al.)', '2022', 'Captured nonlinear irradiance patterns', 'Heavy GPU training cost'],
              ['3', 'MQTT Edge Smart Metering (Patil & Rao)', '2023', 'Reliable feeder telemetry buffering', 'No automated load alerts'],
              ['4', 'Campus BESS Dispatch Optimization (Singh et al.)', '2024', 'Peak tariff reduction via MILP', 'Assumes fixed tariff rates'],
            ]
          ),
          mkHeading('Research Gaps'),
          mkBullets([
            'Existing models rarely expose real-time dispatch insights inside lightweight operator dashboards.',
            'Combined generation forecasting and anomaly alerting tuned for institutional blocks remain scarce.',
          ]),
        ],
      },
      {
        id: makeId('ch'),
        title: 'Problem Statement',
        toc_title: 'Problem Statement',
        blocks: [
          mkHeading('Problem Statement'),
          mkPara(
            'Unmonitored academic distribution feeders experience synchronized afternoon peaks and suboptimal battery charge-discharge schedules. Campus engineers lack a unified software system to forecast short-term rooftop solar output alongside feeder load demand in a repeatable workflow.'
          ),
          {
            id: makeId('blk'),
            type: 'summary',
            text: [
              [
                {
                  text: 'This chapter framed the forecasting and load scheduling challenge that guides our system architecture.',
                },
              ],
            ],
          },
        ],
      },
      {
        id: makeId('ch'),
        title: 'Proposed Solution',
        toc_title: 'Proposed Solution',
        blocks: [
          mkHeading('Overview of the Methodology'),
          mkPara(
            'The proposed methodology combines edge telemetry smoothing, time-series feature engineering, and a calibrated Gradient Boosted forecasting model coupled with battery dispatch rules.'
          ),
          mkHeading('Dataset Design'),
          mkTable(
            'Table 4.1: Composition of the Telemetry Dataset',
            ['Feeder / Source', 'Interval', 'Records', 'Measured Attributes'],
            [
              ['CSE Lab Block Feeder', '5 Min', '25,920', 'kW, kVA, Power Factor, Voltage'],
              ['100kWp Solar Array', '5 Min', '25,920', 'DC/AC Yield, Irradiance'],
              ['Central Battery Bank', '5 Min', '25,920', 'State of Charge (%), Current'],
              ['Weather Node', '15 Min', '8,640', 'Temperature, Cloud Index, Humidity'],
            ]
          ),
        ],
      },
      {
        id: makeId('ch'),
        title: 'System Design and Implementation',
        toc_title: 'System Design and Implementation',
        blocks: [
          mkHeading('Hardware Requirements'),
          mkTable(
            'Table 5.1: Hardware Requirements',
            ['Component', 'Minimum Specification'],
            [
              ['Processor', 'Intel Core i5 / AMD Ryzen 5 or above'],
              ['RAM', '8 GB DDR4 or above'],
              ['Storage', '256 GB SSD'],
              ['Edge Gateway', 'ESP32 / Raspberry Pi 4 with Modbus interface'],
            ]
          ),
          mkHeading('Software Requirements'),
          mkTable(
            'Table 5.2: Software Requirements',
            ['Component', 'Selected Stack'],
            [
              ['Operating System', 'Windows 11 / Ubuntu 22.04 LTS'],
              ['Programming Language', 'Python 3.11'],
              ['Framework & DB', 'Streamlit & SQLite 3'],
            ]
          ),
        ],
      },
      {
        id: makeId('ch'),
        title: 'Tools and Technologies Used',
        toc_title: 'Tools and Technologies Used',
        blocks: [
          mkHeading('Python, Pandas & Scikit-Learn'),
          mkPara(
            'Python drives all telemetry preprocessing, lag-feature creation, model training, and dispatch optimization.'
          ),
          mkHeading('Streamlit & SQLite 3'),
          mkPara(
            'Streamlit hosts live operational graphs and model comparisons while SQLite stores feeder telemetry and advisory audit trails reliably.'
          ),
        ],
      },
      {
        id: makeId('ch'),
        title: 'System Design',
        toc_title: 'System Design',
        blocks: [
          mkHeading('Architectural Overview'),
          mkPara(
            'A four-layer modular architecture separates Edge Acquisition, Forecasting Engine, Dispatch Scheduler, and Streamlit UI.'
          ),
          mkHeading('Database Design'),
          mkTable(
            'Table 7.1: Core SQLite Tables',
            ['Table Name', 'Purpose'],
            [
              ['feeders', 'Registers academic block feeders and rated load limits'],
              ['telemetry_logs', 'Stores voltage, current, solar irradiance, and kW readings'],
              ['forecasts', 'Stores 24-hour predicted solar yield and load'],
              ['dispatch_events', 'Audits automated battery and HVAC load advisories'],
            ]
          ),
        ],
      },
      {
        id: makeId('ch'),
        title: 'Implementation Details',
        toc_title: 'Implementation Details',
        blocks: [
          mkHeading('Modules of the System'),
          mkPara(
            'Core modules include the Telemetry Ingestor, Feature Pipeline, Forecasting Runner, BESS Optimizer, and Reporting View.'
          ),
          mkHeading('Implementation Plan'),
          mkTable(
            'Table 8.1: Phase-2 Implementation Plan',
            ['Phase', 'Work Package', 'Duration'],
            [
              ['1', 'Literature review and campus feeder audit', '2 weeks'],
              ['2', 'Telemetry ingestion schema and cleaning', '2 weeks'],
              ['3', 'Forecasting model training and validation', '3 weeks'],
              ['4', 'Dashboard UI and final evaluation', '3 weeks'],
            ]
          ),
        ],
      },
      {
        id: makeId('ch'),
        title: 'Experimental Analysis',
        toc_title: 'Experimental Analysis',
        blocks: [
          mkHeading('Implementation Results'),
          mkPara(
            'Backtesting over 90 days of campus feeder telemetry verified lower error rates and significant peak shaving gains, summarized in Table 9.1.'
          ),
          mkTable(
            'Table 9.1: Model Evaluation Comparison',
            ['Model', 'Solar MAPE (%)', 'Load RMSE (kW)', 'Peak Grid Reduction (%)'],
            [
              ['Persistence Baseline', '14.8%', '18.4 kW', '4.1%'],
              ['ARIMA', '9.6%', '13.2 kW', '9.5%'],
              ['Gradient Boosted + Edge Features', '4.6%', '6.9 kW', '18.4%'],
            ]
          ),
        ],
      },
      {
        id: makeId('ch'),
        title: 'Conclusion and Future Directions',
        toc_title: 'Conclusion and Future Directions',
        blocks: [
          mkHeading('Conclusion'),
          mkPara(
            'The implemented forecasting and dispatch advisory platform equips BGMIT campus energy teams with reliable solar generation visibility and actionable peak demand reduction strategies using open-source tools.'
          ),
          mkHeading('Future Directions'),
          mkBullets([
            'Integrate campus Electric Vehicle (EV) charging station load scheduling.',
            'Add closed-loop automated relay switching under strict safety interlocks.',
          ]),
        ],
      },
      {
        id: makeId('ch'),
        title: 'Appendix A: Sample Edge Telemetry Payloads',
        toc_title: 'Appendix A',
        is_appendix: true,
        blocks: [
          mkPara(
            'Sample real-time telemetry frames captured from the academic feeders during test runs are recorded in Table A.1.'
          ),
          mkTable(
            'Table A.1: Sample Campus Feeder Readings',
            ['Sl. No.', 'Node ID', 'Solar Yield (kW)', 'Feeder Load (kW)', 'Recommended Action'],
            [
              ['1', 'CSE-BLK-01', '68.4', '54.2', 'Charge BESS (+14.2 kW surplus)'],
              ['2', 'MECH-LAB-02', '41.0', '63.5', 'Discharge BESS to cap grid peak'],
              ['3', 'LIB-BLOCK-03', '59.2', '49.8', 'Maintain balanced grid-tie'],
            ]
          ),
        ],
      },
    ],
    references: [
      {
        id: makeId('ref'),
        text: 'IEEE Standard 1547-2018, "Standard for Interconnection and Interoperability of Distributed Energy Resources", IEEE, 2018.',
        url: '',
      },
      {
        id: makeId('ref'),
        text: 'A. Kumar and S. Verma, "Short-Term Solar Irradiance Forecasting Using Ensemble Regression", IEEE Trans. Sustainable Energy, 2022.',
        url: '',
      },
      {
        id: makeId('ref'),
        text: 'R. Patil and M. Deshmukh, "IoT-Enabled Microgrid Energy Monitoring Using MQTT Gateways", Proc. IEEE SmartGridComm, 2023.',
        url: '',
      },
      {
        id: makeId('ref'),
        text: 'Streamlit & Scikit-Learn Documentation.',
        url: 'https://docs.streamlit.io',
      },
    ],
  };

  base.acknowledgement_paragraphs = buildAutoAcknowledgement(base);
  base.declaration_text = buildAutoDeclaration(base);
  return base;
}

/**
 * Creates a BGMIT VTU Internship Template 2026 pre-populated with the 9-chapter
 * and sub-heading structure, 2026 typography/border/date styling, and faculty
 * details (structure-only draft, no personal report body or private images).
 */
export function createInternshipStructureState(): WizardState {
  const headings = (titles: string[]) =>
    titles.map((text) => ({
      id: makeId('blk'),
      type: 'heading' as const,
      level: 1 as const,
      text,
      numbered: true,
    }));

  const base: WizardState = {
    meta: {
      template: 'bgmit-internship-v1',
      title: 'INTERNSHIP REPORT TITLE',
      short_title: 'INTERNSHIP PROJECT REPORT',
      report_type: 'Internship',
      department: 'Computer Science & Engineering',
      department_short: 'Dept of Computer Science & Engineering',
      academic_year: '2026-2027',
      semester: 'VII',
      degree: 'Bachelor of Engineering',
      university: {
        name: 'Visvesvaraya Technological University',
        location: 'Belagavi',
        pincode: '590018',
      },
      college: {
        society: "B.V.V. SANGHA'S",
        name: 'Biluru Gurubasava Mahaswamiji Institute of Technology',
        short_name: 'BGMIT, Mudhol',
        location: 'MUDHOL-587313',
      },
      logos: {
        university: BUNDLED_UNIVERSITY_LOGO,
        college: BUNDLED_COLLEGE_LOGO,
      },
      cover_font_size: 15,
      certificate_font_size: 15,
      border_width: 2.5,
      front_matter_date_mode: 'blank_line',
      front_matter_date: '',
      internship: {
        organization: 'Edutainer (PAT Technologies Private Limited), Bengaluru',
        industry_supervisor: 'Mr. Bunty Deb',
        industry_supervisor_role: 'Program coordinator',
        internship_coordinator: 'Prof. Ramesh B Kumbar',
        certificate_date: '',
        university_address: 'Jnana Sangama, Machhe, Belagavi 590018',
      },
    },
    team: [
      { id: makeId('mem'), name: 'Mr. Student Name', usn: '2LB23CS000' },
    ],
    guide: {
      name: 'Prof. Ramesh B Kumbar',
      designation: 'Guide',
      department: 'Computer Science & Engineering',
      pronoun: 'his',
    },
    hod: {
      name: 'Dr. Varun P. Sarvade',
      designation: 'Professor and Head',
      pronoun: 'his',
    },
    principal: {
      name: 'Dr. Shravankumar B. Kerur',
      designation: 'Principal',
      pronoun: 'his',
    },
    acknowledgement_custom_mode: false,
    acknowledgement_paragraphs: [],
    acknowledgement_extra: [],
    declaration_custom_mode: false,
    declaration_text: [],
    abstract: [],
    chapters: [
      {
        id: makeId('ch'),
        title: 'Introduction',
        toc_title: 'Introduction',
        blocks: headings([
          'Overview',
          'Internship Domain',
          'Objectives of the Internship',
          'About the Project',
          'Need for the Project',
          'Scope of the Project',
          'Internship Learning Experience',
        ]),
      },
      {
        id: makeId('ch'),
        title: 'About the Organization',
        toc_title: 'About the Organization',
        blocks: headings([
          'Introduction to the Organization',
          'Vision of the Organization',
          'Domain and Services',
          'Technologies Used in the Organization',
          'Organizational Structure',
          'Internship Environment',
          'Internship Activities',
        ]),
      },
      {
        id: makeId('ch'),
        title: 'Objectives of Internship',
        toc_title: 'Objectives of Internship',
        blocks: [],
      },
      {
        id: makeId('ch'),
        title: 'Technologies Used',
        toc_title: 'Technologies Used',
        blocks: headings([
          'Core Technologies & Platforms',
          'Frontend / Application Frameworks',
          'Backend, APIs & Data Tools',
          'Version Control & Deployment Tools',
          'Summary of Technologies',
        ]),
      },
      {
        id: makeId('ch'),
        title: 'Internship Activities',
        toc_title: 'Internship Activities',
        blocks: [],
      },
      {
        id: makeId('ch'),
        title: 'Internship Project',
        toc_title: 'Internship Project',
        blocks: headings([
          'Introduction to the Project',
          'Problem Statement',
          'Objectives of the Project',
          'Technologies Used',
          'System Architecture',
          'Modules of the Project',
          'Workflow',
          'Module Description',
          'Project Outcomes',
          'Screenshots',
        ]),
      },
      {
        id: makeId('ch'),
        title: 'Learning Experiences',
        toc_title: 'Learning Experiences',
        blocks: [],
      },
      {
        id: makeId('ch'),
        title: 'Learning Outcomes',
        toc_title: 'Learning Outcomes',
        blocks: [],
      },
      {
        id: makeId('ch'),
        title: 'Conclusion',
        toc_title: 'Conclusion',
        blocks: [],
      },
    ],
    references: [],
  };

  base.acknowledgement_paragraphs = buildAutoAcknowledgement(base);
  base.declaration_text = buildAutoDeclaration(base);
  return base;
}
