import { useNavigate } from "react-router-dom";
import { useAuth }     from "../components/AuthContext";
import "../components/styles.css";

function ArecanutTree() {
  return (
    <div className="areca-art" aria-hidden="true">
      <div className="areca-art-glow" />
      <svg className="areca-tree" viewBox="0 0 460 430" fill="none" xmlns="http://www.w3.org/2000/svg">
        <ellipse cx="240" cy="399" rx="172" ry="20" fill="#0A2918" fillOpacity=".28" />
        <path d="M231 392C238 315 235 224 250 118" stroke="#A96D38" strokeWidth="23" strokeLinecap="round" />
        <path d="M231 392C238 315 235 224 250 118" stroke="#D29A5B" strokeWidth="7" strokeLinecap="round" strokeDasharray="4 24" />
        <path d="M247 124C184 67 132 62 70 81C126 91 176 114 233 143" fill="#76A84A" />
        <path d="M249 122C193 44 158 24 111 21C155 52 196 92 240 145" fill="#8DC15B" />
        <path d="M251 120C232 42 237 21 262 4C267 50 267 88 259 141" fill="#5E9A43" />
        <path d="M255 121C281 47 311 25 349 22C321 58 293 98 264 145" fill="#8DC15B" />
        <path d="M258 124C318 66 369 54 413 69C363 91 318 115 267 146" fill="#6EA84A" />
        <path d="M253 132C323 109 369 116 405 145C351 143 308 149 262 155" fill="#9BC96A" />
        <path d="M244 133C174 112 133 124 98 153C150 146 194 151 239 160" fill="#679D42" />
        <path d="M251 138C206 87 174 69 142 58M250 139C248 88 253 48 261 19M256 139C286 89 311 58 337 39M260 143C319 106 360 86 393 78M242 147C184 128 147 132 116 145" stroke="#C2D986" strokeOpacity=".66" strokeWidth="2" />
        <g fill="#E9A84A" stroke="#9A612B" strokeWidth="2">
          <ellipse cx="242" cy="158" rx="10" ry="13" transform="rotate(-17 242 158)" />
          <ellipse cx="257" cy="160" rx="10" ry="13" transform="rotate(12 257 160)" />
          <ellipse cx="249" cy="174" rx="10" ry="13" />
        </g>
        <path d="M73 394C115 373 147 382 177 394M302 394C342 375 374 382 409 395" stroke="#A8C875" strokeWidth="5" strokeLinecap="round" />
        <circle cx="87" cy="110" r="5" fill="#D6E9B3" fillOpacity=".7" />
        <circle cx="378" cy="190" r="7" fill="#D6E9B3" fillOpacity=".55" />
        <circle cx="128" cy="246" r="4" fill="#F0C56B" fillOpacity=".8" />
      </svg>
      <span className="areca-art-caption">Arecanut · ಅಡಿಕೆ</span>
    </div>
  );
}

export default function Home() {
  const navigate  = useNavigate();
  const { user }  = useAuth();

  const handleRole = (role) => {
    if (role === "manager") navigate("/manager-verify");
    else navigate(`/login/${role}`);
  };

  return (
    <div className="page-bg">
      <div className="container">
        <section className="home-section">

          <div className="home-intro">
            <div className="eyebrow">Areca farm records and labour management</div>
            <h1 style={{ fontSize:"clamp(34px,6vw,72px)", lineHeight:0.97, margin:"14px 0" }}>
              Areca Farm<br />Management
            </h1>
            <p style={{ color:"rgba(255,255,255,0.88)", fontSize:18, maxWidth:680 }}>
              Owner, manager, worker, and farmer login with saved areca home
              and harvest records. Daily kg tracking, harvest quintal records,
              and real-time price prediction.
            </p>
            {user && (
              <button
                className="btn btn-primary"
                style={{ marginTop:16 }}
                onClick={() => navigate(`/${user.role}`)}
              >
                Go to Dashboard ({user.name})
              </button>
            )}
          </div>

          <ArecanutTree />

          <div className="farm-strip">
            <span>📊 Daily kg Tracking</span>
            <span>🌾 Harvest Quintal Records</span>
            <span>📈 Price Prediction</span>
          </div>

          <div className="role-grid">
            <article className="role-card" onClick={() => handleRole("owner")}>
              <div className="role-icon">O</div>
              <strong>Owner Login</strong>
              <span>Prediction, manager codes, workers, farmers.</span>
            </article>
            <article className="role-card" onClick={() => handleRole("manager")}>
              <div className="role-icon">M</div>
              <strong>Manager Login</strong>
              <span>ಅಡಿಕೆ ಮನೆ and ಅಡಿಕೆ ಕೊಯ್ಲು data entry.</span>
            </article>
            <article className="role-card" onClick={() => handleRole("worker")}>
              <div className="role-icon">W</div>
              <strong>Worker Login</strong>
              <span>See only your ಅಡಿಕೆ ಮನೆ work details.</span>
            </article>
            <article className="role-card" onClick={() => handleRole("farmer")}>
              <div className="role-icon">F</div>
              <strong>Farmer Login</strong>
              <span>See only your ಅಡಿಕೆ ಕೊಯ್ಲು harvest details.</span>
            </article>
          </div>

        </section>
      </div>
    </div>
  );
}
