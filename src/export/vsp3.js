/* The notes comment at the end of the file names the tool and its version;
   every number in it comes from the sized aircraft (CHG-019). */
import { appVersionLabel } from "../lib/designfile.js";
import { selectAirfoil, vspSection } from "../engine/airfoils.js";
import { aircraftGeometry, RAVEN_CONTROLS } from "../engine/geometry.js";

/* NAME TAGS: `<Name>`, NOT `<n>`.
   Every ParmContainer in this file used to emit `<n>Label</n>`. OpenVSP reads
   `<Name>` — NASA's own released RAVEN model uses it 684 times and `<n>` never
   — so every geom in every .vsp3 this tool has ever produced arrived in OpenVSP
   UNNAMED. It was invisible because the geometry still drew: the shapes were
   right and only the tree labels were missing. Found by diffing our output
   against NASA's file rather than by reading our own code. */
export function generateVSP3File(p, SR) {
  /* THE SINGLE SOURCE OF SHAPE. Laid out on NASA's measured RAVEN/SWFT station
     fractions and driven entirely by the user's parameters — see
     engine/geometry.js. The 3D view reads exactly this. */
  const GEO = aircraftGeometry(p, SR);
  // ─── Guard: require valid sizing results before generating geometry ───
  if (!SR || !SR.MTOW || !p || !p.fusLen) return null;

  // ─── Helpers ─────────────────────────────────────────────────────────
  const sci = (v) => {
    const n = isFinite(Number(v)) ? Number(v) : 0;
    if (n === 0) return '0.000000000000000000e+000';
    return n.toExponential(18).replace(/e([+-])(\d+)$/, (_, s, e) => 'e'+s+e.padStart(3,'0'));
  };
  let _c = 1000;
  const ID = () => {
    const ch='ABCDEFGHIJKLMNOPQRSTUVWXYZ'; let s='',n=_c++;
    for(let i=0;i<10;i++){s=ch[n%26]+s;n=Math.floor(n/26);} return s;
  };
  const V = (tag,val) => `<${tag} Value="${sci(val)}" ID="${ID()}"/>`;

  /* THE LEGACY STATION BLOCK IS GONE (CHG-019). This file used to compute
     a second aircraft from the sizing scalars, each with a literal fallback
     (`Number(SR.bWing) || 12.67` and seventeen more: F-R27), for builders
     nothing emitted. Only the notes comment still read them, so a
     multicopter's file described a 12.67 m wing, a boom layout and a V-tail
     clearance verdict on geometry it does not contain. Every geom and every
     note below now comes from GEO and SR. */

  // ─── TE-sweep helper ──────────────────────────────────────────────────
  const sweepTE = (swDeg, halfSpan, rC, tC) => {
    if (halfSpan < 0.01) return swDeg;
    const avgC = (rC + tC) / 2;
    const te = Math.atan(
      Math.tan(swDeg*Math.PI/180) - 2*(1 - tC/rC)/((1+tC/rC)*halfSpan/avgC)
    ) * 180 / Math.PI;
    return isFinite(te) ? te : swDeg*0.5;
  };
  /* THE TAIL SECTION IS THE ONE THE SIZING ANALYSED. engine.js computes the
     tail's wetted area and form factor at vtTC (tailThickness: 0.90 of the
     wing t/c, held to 9-12 %). The V-tail used to be written at the WING's
     t/c (0.15 on the default), so the file's tail was 25 % thicker than the
     one whose drag the sizing counted. The geometry body's own thickRatio is
     used only if the engine published no vtTC. */
  const tailTC = Number(SR.vtTC);
  const tailSec = (b) => SYM_SEC(tailTC > 0 ? tailTC : b.thickRatio);


  // ─── Disk AngelScript — verbatim from joby_s2.vsp3 ───────────────────
  const DS = `//==== Init Is Called Once During Each Custom Geom Construction  ============================//
//==== Avoid Global Variables Unless You Want Shared With All Custom Geoms of This Type =====//
void Init()
{
\t//==== Add Parm Types  =====//
\tstring diameter = AddParm( PARM_DOUBLE_TYPE, "Diameter", "Design" );
\tSetParmValLimits( diameter, 10.0, 0.0, 1.0e12 );
\tSetParmDescript( diameter, "Diameter of Cone" );

\t//==== Add Cross Sections  =====//
\tstring xsec_surf = AddXSecSurf();
\tAppendCustomXSec( xsec_surf, XS_POINT);
\tAppendCustomXSec( xsec_surf, XS_CIRCLE);

\t//==== Add A Default Point Source At Nose ====//
\tSetupCustomDefaultSource( POINT_SOURCE, 0, 0.1, 1.0, 1.0, 1.0 );
}

//==== InitGui Is Called Once During Each Custom Geom Construction ====//
void InitGui()
{
\tAddGui( GDEV_TAB, "Design"  );
\tAddGui( GDEV_YGAP );
\tAddGui( GDEV_DIVIDER_BOX, "Design" );
\tAddGui( GDEV_SLIDER_ADJ_RANGE_INPUT, "Diameter", "Diameter", "Design"  );
}

//==== UpdateGui Is Called Every Time The Gui is Updated ====//
void UpdateGui()
{
}

//==== UpdateSurf Is Called Every Time The Geom is Updated ====//
void UpdateSurf()
{
\tstring geom_id = GetCurrCustomGeom();

\t//==== Set Base XSec Diameter ====//
\tstring dia_parm = GetParm( geom_id, "Diameter", "Design" );
\tdouble dia_val  = GetParmVal( dia_parm );

\t//==== Get The XSecs To Change ====//
\tstring xsec_surf = GetXSecSurf( geom_id, 0 );
\tstring xsec1 = GetXSec( xsec_surf, 1 );

\t//==== Set The Diameter ====//
\tstring xsec1_dia = GetXSecParm( xsec1, "Circle_Diameter" );
\tSetParmVal( xsec1_dia, dia_val );

\tSetVspSurfType( DISK_SURF, -1 );
\tSetVspSurfCfdType( CFD_TRANSPARENT, -1 );
\tSkinXSecSurf();
}

//==== Optional Scale =====//
void Scale(double curr_scale )
{
\tstring geom_id = GetCurrCustomGeom();

\tstring dia_id   = GetParm( geom_id, "Diameter", "Design" );

\tdouble dia = curr_scale * GetParmVal( dia_id );

\tSetParmVal( dia_id, dia );
}
`;

  // ─── Wing XSec builder — exact joby_s2.vsp3 structure ────────────────
  // parm tag = <XSec> (NOT <WingXSec>)  airfoil <Type>2</Type>  curve <Type>7</Type>
  /* A SYMMETRIC 4-DIGIT, used where a surface genuinely is symmetric — every
     tail. `Camber 0` was written for the WING too, which is the defect: the
     sizing loop derives its whole polar from a CAMBERED section, so the
     exported model made no lift at zero incidence and a VSPAERO run on it
     analysed a different aircraft than the one this tool sized.
     See engine/airfoils.js vspSection(). */
  const SYM_SEC = (t) => ({ type: 7, container: "FourSeries",
    parms: { Camber: 0, CamberLoc: 0.2, ThickChord: t }, exact: true });

  const wingXSec = (rC, tC, span, swDeg, swLoc, dihed, twist, tessU, choiceVec, swRef, sec) => {
    const a   = (rC+tC)/2*span;
    const asp = span>0.1 ? span*span/Math.max(a,1e-6) : 0.5;
    const tpr = tC/Math.max(rC,1e-6);
    const swD = swRef !== undefined ? swRef : swDeg;
    const teD = sweepTE(swD, span, rC, tC);
    return `
          <XSec>
            <ParmContainer>
              <ID>${ID()}</ID>
              <Name>Default</Name>
              <XSec>
                ${V('Area',a)}${V('Aspect',asp)}${V('Avg_Chord',a/Math.max(span,1e-6))}
                ${V('Dihedral',dihed)}${V('InCluster',1)}
                ${V('InLEDihedral',-dihed)}${V('InLEMode',0)}${V('InLEStrength',1)}${V('InLESweep',swD)}
                ${V('InTEDihedral',-dihed)}${V('InTEMode',0)}${V('InTEStrength',1)}${V('InTESweep',teD)}
                ${V('OutCluster',1)}
                ${V('OutLEDihedral',dihed)}${V('OutLEMode',0)}${V('OutLEStrength',1)}${V('OutLESweep',swD)}
                ${V('OutTEDihedral',dihed)}${V('OutTEMode',0)}${V('OutTEStrength',1)}${V('OutTESweep',teD)}
                ${V('Root_Chord',rC)}${V('Sec_Sweep',swDeg)}${V('Sec_Sweep_Location',1)}
                ${V('SectTess_U',tessU)}${V('Span',span)}
                ${V('Sweep',swDeg)}${V('Sweep_Location',swLoc)}
                ${V('Taper',tpr)}${V('Tip_Chord',tC)}
                ${V('Twist',twist)}${V('Twist_Location',0.25)}
              </XSec>
            </ParmContainer>
            <XSec>
              <Type>2</Type>
              <GroupName>XSec</GroupName>
              <DriverGroup>
                <NumVar>8</NumVar><NumChoices>3</NumChoices>
                <ChoiceVec>${choiceVec}</ChoiceVec>
              </DriverGroup>
              <XSecCurve>
                <ParmContainer>
                  <ID>${ID()}</ID><Name>${sec.container}</Name>
                  <Cap>
                    ${V('LE_Cap_Length',1)}${V('LE_Cap_Offset',0)}${V('LE_Cap_Strength',0.5)}${V('LE_Cap_Type',1)}
                    ${V('TE_Cap_Length',1)}${V('TE_Cap_Offset',0)}${V('TE_Cap_Strength',0.5)}${V('TE_Cap_Type',1)}
                  </Cap>
                  <Close>
                    ${V('LE_Close_AbsRel',0)}${V('LE_Close_Thick',0)}${V('LE_Close_Thick_Chord',0)}${V('LE_Close_Type',0)}
                    ${V('TE_Close_AbsRel',0)}${V('TE_Close_Thick',0)}${V('TE_Close_Thick_Chord',0)}${V('TE_Close_Type',0)}
                  </Close>
                  <Trim>
                    ${V('LE_Trim_AbsRel',0)}${V('LE_Trim_Thick',0)}${V('LE_Trim_Thick_Chord',0)}${V('LE_Trim_Type',0)}${V('LE_Trim_X',0)}${V('LE_Trim_X_Chord',0)}
                    ${V('TE_Trim_AbsRel',0)}${V('TE_Trim_Thick',0)}${V('TE_Trim_Thick_Chord',0)}${V('TE_Trim_Type',0)}${V('TE_Trim_X',0)}${V('TE_Trim_X_Chord',0)}
                  </Trim>
                  <XSecCurve>
                    ${Object.entries(sec.parms).map(([k, x]) => V(k, x)).join('')}${V('Chord',tC)}
                    ${V('DeltaX',0)}${V('DeltaY',0)}${V('EqArcLenFlag',1)}${V('FitDegree',7)}
                    ${V('Invert',0)}${V('Scale',1)}${V('ShiftLE',0)}${V('Theta',0)}
                  </XSecCurve>
                </ParmContainer>
                <XSecCurve><Type>${sec.type}</Type></XSecCurve>
              </XSecCurve>
            </XSec>
          </XSec>`;
  };

  /* ── OpenVSP CONTROL SURFACES ────────────────────────────────────────
     An SS_Control sub-surface, written to the same schema RAVEN's own file
     uses (SubSurfaceInfo Type 3). Before this the exporter wrote
     `<SubSurfaces/>` on every wing, so a model opened in OpenVSP had no
     flaps, no ailerons and no rudder — nothing to assign a deflection to and
     nothing for VSPAERO to hinge.

     EtaFlag = 1 means the span fractions drive the surface and OpenVSP
     recomputes UStart/UEnd itself on load; the U values written here are the
     linear estimate, present only so the file is well formed.
     LE_Flag = 0 puts it on the trailing edge. Surf_Type 2 is both surfaces. */
  const ssControl = (name, eta0, eta1, chord) => `
          <SubSurface>
            <ParmContainer>
              <ID>${ID()}</ID><Name>${name}</Name>
              <SubSurface>${V('CreateBeamElements',0)}${V('IncludeFlag',0)}${V('IncludedElements',-1)}${V('KeepDelShellElements',0)}${V('MainSurfIndx',0)}</SubSurface>
              <SS_Control>
                ${V('Abs_Rel_Flag',1)}${V('EndAngle',90)}${V('EndAngleFlag',0)}
                ${V('EtaEnd',eta1)}${V('EtaFlag',1)}${V('EtaStart',eta0)}
                ${V('LE_Flag',0)}${V('Length_C_End',chord)}${V('Length_C_Start',chord)}
                ${V('SE_Const_Flag',1)}${V('SameAngleFlag',1)}
                ${V('StartAngle',90)}${V('StartAngleFlag',0)}
                ${V('Surf_Type',2)}${V('Tess_Num',15)}${V('Test_Type',0)}
                ${V('UEnd',0.5+0.25*eta1)}${V('UStart',0.5+0.25*eta0)}
              </SS_Control>
            </ParmContainer>
            <SubSurfaceInfo><Type>3</Type></SubSurfaceInfo>
          </SubSurface>`;

  // ─── Wing Geom builder ────────────────────────────────────────────────
  // xRot: X_Rotation (0 = flat wing/stab, 90 = vertical fin if ever needed)
  // sym:  Sym_Planar_Flag (2 = XZ symmetric, 0 = no symmetry)
  const wingGeom = (label, R,G,B, xLoc,zLoc, xRot,
                    rC,tC,halfSpan,swDeg,dihed,twist,

                    tessW, sym, totSpan, totArea, totChord, subs = '', sec = null) => {
    const s0 = wingXSec(1.0, rC, 1.0, 0, 0.0, 0, 0, 6, '1, 5, 6, ', swDeg, sec);
    const s1 = wingXSec(rC, tC, halfSpan, swDeg, 0.0, dihed, twist, 6, '1, 3, 2, ', undefined, sec);
    return `
    <Geom>
      <ParmContainer>
        <ID>${ID()}</ID><Name>${label}</Name>
        <Attach>${V('Rots_Attach_Flag',0)}${V('Trans_Attach_Flag',0)}${V('U_Attach_Location',1e-6)}${V('V_Attach_Location',1e-6)}</Attach>
        <Shape>${V('Tess_U',16)}${V('Tess_W',tessW)}${V('Wake',0)}</Shape>
        <Sym>${V('Sym_Ancestor',1)}${V('Sym_Ancestor_Origin_Flag',1)}${V('Sym_Axial_Flag',0)}${V('Sym_Planar_Flag',sym)}${V('Sym_Rot_N',2)}</Sym>
        <WingGeom>
          ${V('LECluster',0.25)}${V('RelativeDihedralFlag',0)}${V('RelativeTwistFlag',0)}
          ${V('RotateAirfoilMatchDideralFlag',0)}${V('TECluster',0.25)}
          ${V('TotalArea',totArea)}${V('TotalChord',totChord)}
          ${V('TotalProjectedSpan',totSpan)}${V('TotalSpan',totSpan)}
        </WingGeom>
        <XForm>
          ${V('Abs_Or_Relitive_flag',1)}${V('Last_Scale',1)}${V('Origin',0)}${V('Scale',1)}
          ${V('X_Location',xLoc)}${V('X_Rel_Location',xLoc)}
          ${V('X_Rel_Rotation',xRot)}${V('X_Rotation',xRot)}
          ${V('Y_Location',0)}${V('Y_Rel_Location',0)}
          ${V('Y_Rel_Rotation',0)}${V('Y_Rotation',0)}
          ${V('Z_Location',zLoc)}${V('Z_Rel_Location',zLoc)}
          ${V('Z_Rel_Rotation',0)}${V('Z_Rotation',0)}
        </XForm>
      </ParmContainer>
      <GeomBase>
        <TypeName>Wing</TypeName><TypeID>5</TypeID><TypeFixed>0</TypeFixed>
        <ParentID>NONE</ParentID><Child_List/>
      </GeomBase>
      <Material><Name>Default</Name></Material>
      <Wire_Color>
        <ParmContainer><ID>${ID()}</ID><Name>Default</Name>
          <Color_Parm>${V('Alpha',255)}${V('Blue',B)}${V('Green',G)}${V('Red',R)}</Color_Parm>
        </ParmContainer>
      </Wire_Color>
      <Textures><Num_of_Tex>0</Num_of_Tex></Textures>
      <Geom><Set_List>1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, </Set_List>${subs ? `<SubSurfaces>${subs}
        </SubSurfaces>` : '<SubSurfaces/>'}</Geom>
      <WingGeom>
        <ParmContainer><ID>${ID()}</ID><Name>Default</Name></ParmContainer>
        <XSecSurf>${s0}${s1}
        </XSecSurf>
      </WingGeom>
    </Geom>`;
  };

  // ─── Disk Geom builder ────────────────────────────────────────────────
  const diskGeom = (label, R,G,B, xA,yA,zA, yRot, diameter, sym) => `
    <Geom>
      <CustomGeom>
        <Diameter Value="${sci(diameter)}" ID="${ID()}"/>
        <ScriptFileModule>Disk</ScriptFileModule>
        <ScriptFileContents>${DS}</ScriptFileContents>
      </CustomGeom>
      <ParmContainer>
        <ID>${ID()}</ID><Name>${label}</Name>
        <Attach>${V('Rots_Attach_Flag',0)}${V('Trans_Attach_Flag',0)}${V('U_Attach_Location',1e-6)}${V('V_Attach_Location',1e-6)}</Attach>
        <Design>${V('Diameter',diameter)}</Design>
        <Shape>${V('Tess_U',8)}${V('Tess_W',9)}${V('Wake',0)}</Shape>
        <Sym>${V('Sym_Ancestor',1)}${V('Sym_Ancestor_Origin_Flag',1)}${V('Sym_Axial_Flag',0)}${V('Sym_Planar_Flag',sym)}${V('Sym_Rot_N',2)}</Sym>
        <XForm>
          ${V('Abs_Or_Relitive_flag',1)}${V('Last_Scale',1)}${V('Origin',0)}${V('Scale',1)}
          ${V('X_Location',xA)}${V('X_Rel_Location',xA)}${V('X_Rel_Rotation',0)}${V('X_Rotation',0)}
          ${V('Y_Location',yA)}${V('Y_Rel_Location',yA)}${V('Y_Rel_Rotation',yRot)}${V('Y_Rotation',yRot)}
          ${V('Z_Location',zA)}${V('Z_Rel_Location',zA)}${V('Z_Rel_Rotation',0)}${V('Z_Rotation',0)}
        </XForm>
      </ParmContainer>
      <GeomBase>
        <TypeName>Disk</TypeName><TypeID>9</TypeID><TypeFixed>0</TypeFixed>
        <ParentID>NONE</ParentID><Child_List/>
      </GeomBase>
      <Material><Name>Default</Name></Material>
      <Wire_Color>
        <ParmContainer><ID>${ID()}</ID><Name>Default</Name>
          <Color_Parm>${V('Alpha',255)}${V('Blue',B)}${V('Green',G)}${V('Red',R)}</Color_Parm>
        </ParmContainer>
      </Wire_Color>
      <Textures><Num_of_Tex>0</Num_of_Tex></Textures>
      <Geom><Set_List>1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, </Set_List><SubSurfaces/></Geom>
    </Geom>`;

  // ─── Fuselage XSec builder (proven working) ───────────────────────────
  const fusXSec = st => `
          <XSec>
            <ParmContainer>
              <ID>${ID()}</ID><Name>Default</Name>
              <XSec>
                ${V('AllSym',0)}
                ${V('BottomLAngle',st.bA)}${V('BottomLAngleSet',1)}${V('BottomLCurve',0)}${V('BottomLCurveSet',0)}
                ${V('BottomLRAngleEq',1)}${V('BottomLRCurveEq',0)}${V('BottomLRSlewEq',0)}${V('BottomLRStrengthEq',0)}
                ${V('BottomLSlew',0)}${V('BottomLSlewSet',1)}${V('BottomLStrength',st.bS)}${V('BottomLStrengthSet',1)}
                ${V('BottomRAngle',st.bA)}${V('BottomRAngleSet',1)}${V('BottomRCurve',0)}${V('BottomRCurveSet',0)}
                ${V('BottomRSlew',0)}${V('BottomRSlewSet',1)}${V('BottomRStrength',st.bS)}${V('BottomRStrengthSet',1)}
                ${V('ContinuityBottom',0)}${V('ContinuityLeft',0)}${V('ContinuityRight',0)}${V('ContinuityTop',0)}
                ${V('LeftLAngle',st.tA)}${V('LeftLAngleSet',1)}${V('LeftLCurve',0)}${V('LeftLCurveSet',0)}
                ${V('LeftLRAngleEq',1)}${V('LeftLRCurveEq',0)}${V('LeftLRSlewEq',0)}${V('LeftLRStrengthEq',0)}
                ${V('LeftLSlew',0)}${V('LeftLSlewSet',1)}${V('LeftLStrength',st.tS)}${V('LeftLStrengthSet',1)}
                ${V('LeftRAngle',st.tA)}${V('LeftRAngleSet',1)}${V('LeftRCurve',0)}${V('LeftRCurveSet',0)}
                ${V('LeftRSlew',0)}${V('LeftRSlewSet',1)}${V('LeftRStrength',st.tS)}${V('LeftRStrengthSet',1)}
                ${V('RLSym',1)}${V('RefLength',st.refLen || 1)}
                ${V('RightLAngle',st.tA)}${V('RightLAngleSet',1)}${V('RightLCurve',0)}${V('RightLCurveSet',0)}
                ${V('RightLRAngleEq',1)}${V('RightLRCurveEq',0)}${V('RightLRSlewEq',0)}${V('RightLRStrengthEq',0)}
                ${V('RightLSlew',0)}${V('RightLSlewSet',1)}${V('RightLStrength',st.tS)}${V('RightLStrengthSet',1)}
                ${V('RightRAngle',st.tA)}${V('RightRAngleSet',1)}${V('RightRCurve',0)}${V('RightRCurveSet',0)}
                ${V('RightRSlew',0)}${V('RightRSlewSet',1)}${V('RightRStrength',st.tS)}${V('RightRStrengthSet',1)}
                ${V('SectTess_U',6)}${V('Spin',0)}${V('TBSym',1)}
                ${V('TopLAngle',st.tA)}${V('TopLAngleSet',1)}${V('TopLCurve',0)}${V('TopLCurveSet',0)}
                ${V('TopLRAngleEq',1)}${V('TopLRCurveEq',0)}${V('TopLRSlewEq',0)}${V('TopLRStrengthEq',0)}
                ${V('TopLSlew',0)}${V('TopLSlewSet',1)}${V('TopLStrength',st.tS)}${V('TopLStrengthSet',1)}
                ${V('TopRAngle',st.tA)}${V('TopRAngleSet',1)}${V('TopRCurve',0)}${V('TopRCurveSet',0)}
                ${V('TopRSlew',0)}${V('TopRSlewSet',1)}${V('TopRStrength',st.tS)}${V('TopRStrengthSet',1)}
                ${V('XLocPercent',st.p)}${V('XRotate',0)}${V('YLocPercent',0)}${V('YRotate',0)}${V('ZLocPercent',st.zp || 0)}${V('ZRotate',0)}
              </XSec>
            </ParmContainer>
            <XSec>
              <Type>0</Type><GroupName>XSec</GroupName>
              <XSecCurve>
                <ParmContainer>
                  <ID>${ID()}</ID><Name>Default</Name>
                  <XSecCurve>
                    ${V('DeltaX',0)}${V('DeltaY',0)}
                    ${st.ell?V('Ellipse_Height',st.H):''}
                    ${st.ell?V('Ellipse_Width', st.W):''}
                    ${V('Scale',1)}${V('ShiftLE',0)}${V('Theta',0)}
                  </XSecCurve>
                </ParmContainer>
                <XSecCurve><Type>${st.ell?2:0}</Type></XSecCurve>
              </XSecCurve>
            </XSec>
          </XSec>`;

  // ─── Fuselage Geom builder (used for main body AND boom rods) ─────────
  // yRot: Y_Rotation (-90 = points upward/+Z; 0 = default along +X)
  const fusGeom = (label, R,G,B, xLoc,yLoc,zLoc, yRot, length, sym, stations, tessU=16, tessW=17) => `
    <Geom>
      <ParmContainer>
        <ID>${ID()}</ID><Name>${label}</Name>
        <Attach>${V('Rots_Attach_Flag',0)}${V('Trans_Attach_Flag',0)}${V('U_Attach_Location',1e-6)}${V('V_Attach_Location',1e-6)}</Attach>
        <Design>${V('Length',length)}${V('OrderPolicy',0)}</Design>
        <Shape>${V('Tess_U',tessU)}${V('Tess_W',tessW)}</Shape>
        <Sym>${V('Sym_Ancestor',1)}${V('Sym_Ancestor_Origin_Flag',1)}${V('Sym_Axial_Flag',0)}${V('Sym_Planar_Flag',sym)}${V('Sym_Rot_N',2)}</Sym>
        <XForm>
          ${V('Abs_Or_Relitive_flag',1)}${V('Last_Scale',1)}${V('Origin',0)}${V('Scale',1)}
          ${V('X_Location',xLoc)}${V('X_Rel_Location',xLoc)}${V('X_Rel_Rotation',0)}${V('X_Rotation',0)}
          ${V('Y_Location',yLoc)}${V('Y_Rel_Location',yLoc)}${V('Y_Rel_Rotation',yRot)}${V('Y_Rotation',yRot)}
          ${V('Z_Location',zLoc)}${V('Z_Rel_Location',zLoc)}${V('Z_Rel_Rotation',0)}${V('Z_Rotation',0)}
        </XForm>
      </ParmContainer>
      <GeomBase>
        <TypeName>Fuselage</TypeName><TypeID>4</TypeID><TypeFixed>0</TypeFixed>
        <ParentID>NONE</ParentID><Child_List/>
      </GeomBase>
      <Material><Name>Default</Name></Material>
      <Wire_Color>
        <ParmContainer><ID>${ID()}</ID><Name>Default</Name>
          <Color_Parm>${V('Alpha',255)}${V('Blue',B)}${V('Green',G)}${V('Red',R)}</Color_Parm>
        </ParmContainer>
      </Wire_Color>
      <Textures><Num_of_Tex>0</Num_of_Tex></Textures>
      <Geom><Set_List>1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, </Set_List><SubSurfaces/></Geom>
      <FuselageGeom>
        <ParmContainer><ID>${ID()}</ID><Name>Default</Name></ParmContainer>
        <XSecSurf>${stations.map(fusXSec).join('')}
        </XSecSurf>
      </FuselageGeom>
    </Geom>`;

  /* THE SECTION THE SIZING LOOP ACTUALLY USED, not Camber 0. engine.js picks
     an airfoil (engine/airfoils.js selectAirfoil) and computes the entire
     polar from it; this file then exported a symmetric one, so the shape and
     the analysis shipped together disagreed. */
  /* THE SECTION THE SIZING LOOP ACTUALLY CHOSE — taken from SR, not chosen
     again here. Re-running selectAirfoil in the exporter looked equivalent and
     was not: it needs the wing Reynolds number, the sizing result publishes it
     as `Re_` and this file asked for `Re_wing`, so the fallback 6e6 was used
     and the exporter picked NACA 65-415 where the engine had picked NACA
     65(2)-415. A different section, exported as if it were the analysed one.
     Deriving a quantity a second time is how they drift; the engine already
     publishes its answer, so use it. */
  const wingSec = (() => {
    const sel = SR?.selAF || (() => {
      try {
        const Re = Number(SR?.Re_) || 6e6;
        const CL = Number(SR?.CLcruise) || Number(p?.clDesign) || 0.5;
        return selectAirfoil(p || {}, Re, CL)?.selAF || null;
      } catch { return null; }
    })();
    return sel ? vspSection(sel) : null;
  })();

  /* =====================================================================
     GEOMS FROM THE SHARED GEOMETRY — the export and the 3D view are now the
     SAME aircraft
     =====================================================================
     THIS FILE USED TO COMPUTE ITS OWN STATIONS, and three comments in this
     codebase claimed it shared engine/geometry.js when it did not. They
     disagreed in substance, not just in detail: the exporter put the tip
     rotors at `yTipRot = bW/2` (exactly on the wingtip) and the lift booms at
     `yBoom = fD/2 + Rrot + 0.2` (a clearance rule), while the viewer used
     NASA's measured stations — sponsons at 0.431 of the half-span and tip
     rotors 4% OUTBOARD of the tip. So the .vsp3 a user downloaded was a
     different aeroplane from the one they had just been looking at.

     Everything is now emitted by walking `aircraftGeometry(p, SR)`, which is
     laid out on the RAVEN/SWFT station fractions and driven entirely by the
     user's own parameters. Change a rotor count, a span, a fuselage length or
     the configuration and both the picture and the file follow.

     The XML builders below are unchanged and already proven to load; only WHAT
     they are asked to draw has changed. Rotors stay `Disk` geoms rather than
     native `Propeller` geoms: NASA's Propeller blocks carry 30 blade sections
     and run to 150 kB each, and with no OpenVSP available here to open the
     result, shipping an unverifiable format change would risk a file that does
     not load at all. The rotor design data NASA carry on a Propeller —
     diameter, blade count, solidity — is written into the notes comment at
     the end of the file instead, so nothing is lost. */
  /* THE SECTION OFFSETS GO INTO THE FILE (CHG-019). Every station carries a
     vertical offset dz, which is how RAVEN raises its tail boom above the
     cabin centreline (0.636 m at the tail on the default design). This file
     wrote ZLocPercent 0 at every station, so the exported fuselage was
     straight: the wing sat 0.84 m and the tail 0.40 m above it, attached
     to nothing, and every hybrid nacelle lost its own offsets. OpenVSP
     stores ZLocPercent as a fraction of the body's length; geometry.js
     builds dz the other way (`dz: st.dz * fL`, from RAVEN's file), so the
     inverse is dz / length. */
  const toFusStations = (b) => b.stations.map(st => ({
    p: st.t, W: st.w, H: st.h, tA: 0, bA: 0, tS: 1.0, bS: 1.0,
    ell: st.w > 0.02 && st.h > 0.02, refLen: (b.x1 - b.x0) || 1,
    zp: (st.dz || 0) / ((b.x1 - b.x0) || 1),
  }));

  function geomsFromSharedGeometry() {
    const out = [];
    for (const b of GEO.bodies) {
      if (b.kind === "fuselage")
        out.push(fusGeom('Fuselage', 0,0,0, b.x0, b.y, b.z, 0, b.x1 - b.x0, 0,
                         toFusStations(b), 16, 17));
      else if (b.kind === "sponson")
        out.push(fusGeom(b.label || 'Sponson', 90,96,104, b.x0, b.y, b.z, 0,
                         b.x1 - b.x0, 0, toFusStations(b), 12, 13));
      else if (b.kind === "nacelle")
        out.push(fusGeom(b.label || 'Nacelle', 120,140,160, b.x0, b.y, b.z, 0,
                         b.x1 - b.x0, 0, toFusStations(b), 10, 11));
      else if (b.kind === "wing")
        /* One sub-surface per control surface, taken from the RIGHT side only:
           the wing geom is a half wing with Sym_Planar_Flag 2, so OpenVSP
           mirrors both the surface and its controls. Emitting both sides would
           duplicate every flap. */
        out.push(wingGeom('MainWing', 0,0,255, b.x, b.z, 0,
                          b.rootChord, b.tipChord, b.span/2, b.sweepDeg||0, 0, -1.5,
                          33, 2, b.span, b.span*(b.rootChord+b.tipChord)/2,
                          (b.rootChord+b.tipChord)/2,
                          GEO.bodies.filter(c => c.kind === "control"
                              && c.surface === "wing" && c.side > 0)
                            .map(c => ssControl(String(c.label).replace(/ R$/, '')
                                       .replace(/\s+/g, '_'),
                                       c.eta0, c.eta1, c.chordFrac)).join(''),
                          /* THE LIVE WING EMISSION. This file has TWO — a
                             legacy `wingXML` built from the sizing scalars and
                             this one, driven by the geometry bodies, which is
                             the one that reaches the output. Patching the
                             first and testing the file showed FourSeries
                             everywhere and looked like the section had failed
                             to apply; it had simply been applied to the branch
                             nothing emits. */
                          wingSec || SYM_SEC(b.thickRatio)));
      else if (b.kind === "vtail")
        /* THE V-TAIL AT ITS OWN SWEEP. It was written with Sweep 0 while the
           3-D view and the sizing carry sweep_vt (34.44 deg on the default
           lift+cruise design), so the file's tail had a straight leading edge
           the aircraft does not. The section is the sized tail thickness, not
           the wing's: see tailSec. */
        out.push(wingGeom('VTail', 255,215,0, b.x, b.z, 0,
                          b.rootChord, b.tipChord, b.span, b.sweepDeg ?? 0, b.dihedralDeg ?? 45, 0,
                          17, 2, b.span*2, b.span*(b.rootChord+b.tipChord)/2,
                          (b.rootChord+b.tipChord)/2,
                          /* THE RUDDER COMES FROM THE MEASURED TABLE, NOT FROM A
                             DRAWN BODY. The viewer stopped drawing a separate
                             rudder panel — a control surface is a SUB-SURFACE on
                             its parent, which is how OpenVSP models one and how
                             RAVEN's own file carries it — and this export read
                             the drawn bodies, so the .vsp3 silently lost its
                             rudder with them. The exported model must have the
                             control surface whether or not the viewer paints it
                             a different colour, so it is written straight from
                             RAVEN_CONTROLS.vtail. */
                          RAVEN_CONTROLS.vtail
                            .map(c => ssControl(String(c.name).replace(/\s+/g, '_'),
                                       c.eta0, c.eta1, c.chord)).join(''),
                          tailSec(b)));
      else if (b.kind === "vfin") {
        /* THE CONVENTIONAL TAIL WAS NEVER EXPORTED (CHG-019). The hybrid
           layout, the app's default, carries a vertical fin and an all-moving
           stabilator; this loop had no branch for either, so its .vsp3 had
           no tail at all. A fin is a half wing stood on its root: one panel,
           no planar symmetry, turned about x. +90 deg takes the panel's span
           direction (+y) to +z, so the fin stands up; the ventral fin, which
           the geometry carries with a negative span, takes -90 and hangs
           below. The rudder is RAVEN's measured SS_Control, which in RAVEN's
           file sits on the fin; the ventral fin carries none. */
        const h = Math.abs(b.span), up = b.span >= 0;
        const upper = /Vertical fin/.test(b.label || "");
        out.push(wingGeom(upper ? 'VerticalFin' : 'VentralFin', 255,215,0,
                          b.x, b.z, up ? 90 : -90,
                          b.rootChord, b.tipChord, h, b.sweepDeg ?? 0, 0, 0,
                          17, 0, h, h*(b.rootChord+b.tipChord)/2,
                          (b.rootChord+b.tipChord)/2,
                          upper ? RAVEN_CONTROLS.vtail
                            .map(c => ssControl(String(c.name).replace(/\s+/g, '_'),
                                       c.eta0, c.eta1, c.chord)).join('') : '',
                          tailSec(b)));
      }
      else if (b.kind === "htail")
        /* All-moving: the surface IS the control, so no sub-surface. Mirrored
           like the main wing, from a half span. */
        out.push(wingGeom(b.allMoving ? 'Stabilator' : 'HorizontalTail', 255,215,0,
                          b.x, b.z, 0,
                          b.rootChord, b.tipChord, b.span/2, b.sweepDeg ?? 0, b.dihedralDeg ?? 0, 0,
                          17, 2, b.span, b.span*(b.rootChord+b.tipChord)/2,
                          (b.rootChord+b.tipChord)/2, '', tailSec(b)));
      else if (b.kind === "boom" && b.stations)
        /* A BOOM THAT CARRIES STATIONS IS LOFTED, as the 3-D view lofts it
           (mesh.js draws it with loftFaces). It was written as the straight
           two-station tube below, 1.4 x radius wide, so the file had a
           0.124 m pipe where the view draws a 0.178 m section rising 0.32 m
           toward the tail (CHG-019). */
        out.push(fusGeom(b.label || 'Boom', 90,96,104, b.x0, b.y, b.z, 0,
                         b.x1 - b.x0, 0, toFusStations(b), 12, 13));
      else if (b.kind === "boom") {
        /* A radial arm on a rotor-borne layout: a slim pod along its own axis. */
        const len = Math.hypot(b.x1-(b.x0), b.y-(b.y0 ?? b.y)) || 0.5;
        const R2 = b.radius || 0.1;
        out.push(fusGeom(b.label || 'Arm', 90,96,104, b.x0, b.y0 ?? b.y, b.z,
          Math.atan2(b.y - (b.y0 ?? b.y), b.x1 - b.x0) * 180/Math.PI, len, 0,
          [{p:0,W:R2*1.4,H:R2*1.4,tA:0,bA:0,tS:1,bS:1,ell:true,refLen:len},
           {p:1,W:R2*1.4,H:R2*1.4,tA:0,bA:0,tS:1,bS:1,ell:true,refLen:len}], 6, 9));
      }
      else if (b.kind === "rotor")
        /* yRot 90 = disk horizontal (lift); 0 = disk vertical (cruise thrust).
           A tilting rotor is exported in its CRUISE attitude, matching how the
           3D view draws it, so the two never disagree. */
        out.push(diskGeom(b.label || 'Rotor', b.tilting?64:206, b.tilting?144:150,
                          b.tilting?216:70, b.x, b.y, b.z, b.tilting?0:90,
                          b.radius*2, 0));
      else if (b.kind === "pusher")
        out.push(diskGeom('CruisePusher', 90,196,140, b.x, b.y, b.z, 0, b.radius*2, 0));
    }
    return out.join(String.fromCharCode(10));
  }

  /* ── THE NOTES COMMENT ────────────────────────────────────────────────
     Written from GEO and SR only (CHG-019). It used to name a project
     ("Trail1 eVTOL | Wright State University") and print a wing, a static
     margin, a boom layout and a V-tail clearance verdict from the legacy
     block's fallbacks, whether or not the aircraft had any of them. Now a
     wingless layout says it has no wing, a quantity the engine did not
     publish is left out rather than invented, and nothing here is a verdict.
     The reference values are the ones VSPAERO asks for. An XML comment may
     not contain two hyphens in a row, so the text is stripped of them. */
  const notes = (() => {
    const num = (v) => typeof v === "number" && Number.isFinite(v);
    const f = (v, d) => Number(v).toFixed(d);
    const lines = [`eVTOL Sizer ${appVersionLabel()}: OpenVSP geometry export`,
      `Layout: ${SR.configType || p.configType}. Every geom is written from the geometry the 3-D view draws.`];
    const wing = GEO.bodies.find(b => b.kind === "wing");
    if (wing && num(SR.Swing) && num(SR.bWing) && num(SR.MAC))
      lines.push(`VSPAERO reference: Sref ${f(SR.Swing, 3)} m^2, bref ${f(SR.bWing, 3)} m, cref (MAC) ${f(SR.MAC, 3)} m.`);
    else if (!wing)
      lines.push("No wing: this layout has no reference area, span or chord.");
    if (num(SR.xCGtotal)) lines.push(`Xcg ${f(SR.xCGtotal, 3)} m aft of the nose (gross weight).`);
    if (num(SR.MTOW)) lines.push(`MTOW ${f(SR.MTOW, 1)} kg.`);
    const surfName = { wing: "MainWing", vtail: "VTail", htail: "Stabilator" };
    for (const b of GEO.bodies.filter(b => ["wing", "vtail", "vfin", "htail"].includes(b.kind))) {
      const name = b.kind === "vfin" ? (/Vertical fin/.test(b.label || "") ? "VerticalFin" : "VentralFin")
        : b.kind === "htail" && !b.allMoving ? "HorizontalTail" : surfName[b.kind];
      const sec = b.kind === "wing"
        ? (SR.selAF?.name ? `section ${SR.selAF.name}` : `symmetric, t/c ${f(b.thickRatio, 3)}`)
        : `symmetric, t/c ${f(tailTC > 0 ? tailTC : b.thickRatio, 3)}`;
      const span = b.kind === "vtail" ? `panel span ${f(b.span, 3)} m, dihedral ${f(b.dihedralDeg ?? 45, 1)} deg`
        : b.kind === "vfin" ? `height ${f(Math.abs(b.span), 3)} m` : `span ${f(b.span, 3)} m`;
      lines.push(`${name}: ${span}, LE sweep ${f(b.sweepDeg ?? 0, 2)} deg, ${sec}${b.allMoving ? ", all-moving" : ""}.`);
    }
    const discs = GEO.bodies.filter(b => b.kind === "rotor" || b.kind === "pusher");
    if (discs.length) {
      const groups = [["lift", discs.filter(b => b.kind === "rotor" && !b.tilting)],
        ["tilting, written in cruise attitude", discs.filter(b => b.kind === "rotor" && b.tilting)],
        ["pusher", discs.filter(b => b.kind === "pusher")]].filter(([, g]) => g.length);
      const parts = groups.map(([k, g]) =>
        `${g.length} ${k}, D ${[...new Set(g.map(b => f(b.radius * 2, 3)))].join(" / ")} m`).join("; ");
      lines.push(`Rotors: ${discs.length} Disk geoms (${parts}).`);
      if (num(SR.Nbld) || num(SR.solidityUsed))
        lines.push(`Rotor blades ${num(SR.Nbld) ? SR.Nbld : "not published"}, solidity `
          + `${num(SR.solidityUsed) ? f(SR.solidityUsed, 4) : "not published"} (the sizing's `
          + "rotor values; a Disk geom carries the diameter only).");
    }
    const wheels = GEO.bodies.filter(b => b.kind === "wheel").length;
    if (wheels) lines.push(`Not exported: landing gear (${wheels} wheels).`);
    return lines.map(s => "       " + String(s).replace(/-{2,}/g, "-")).join(String.fromCharCode(10)).replace(/^ {7}/, "");
  })();

  const xml = `<?xml version="1.0"?>
<Vsp_Geometry>
  <Version>4</Version>
  <Vehicle>
    <ParmContainer>
      <ID>${ID()}</ID>
      <Name>Vehicle</Name>
    </ParmContainer>
${geomsFromSharedGeometry()}
  </Vehicle>
  <!-- ${notes}
  -->
</Vsp_Geometry>`;

  return xml;
}
