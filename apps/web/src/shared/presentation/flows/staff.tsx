import { Action, Entry, Panel, Row, Submit } from "./controls.tsx";
import { profiles, useFlow } from "./session.tsx";
const home = profiles.Organizer.home;
export function Staff() {
  const { league: l, go, update } = useFlow();
  return (
    <Panel title="Miembros y roles" kicker={l.organization}>
      {!l.staff ? (
        <Submit
          label="Invitar colaborador"
          save={(read) => update({ staff: read("staff") }, "Invitación enviada a " + read("staff"))}
        >
          <Entry type="email" label="Correo electrónico" name="staff" value="luz@example.test" />
        </Submit>
      ) : (
        <>
          <Row label={l.staff}>
            {l.access ? "Puede gestionar competiciones" : "Sin permisos de gestión"}
          </Row>
          <Action
            onClick={() =>
              update(
                { access: !l.access },
                (l.access ? "Permiso revocado · " : "Permiso concedido · ") + l.staff,
              )
            }
          >
            {l.access ? "Revocar permiso" : "Aceptar invitación y conceder permiso"}
          </Action>
          <Action
            secondary
            onClick={() => update({ staff: "", access: false }, "Acceso retirado · " + l.staff)}
          >
            {l.access ? "Retirar acceso" : "Cancelar invitación"}
          </Action>
        </>
      )}
      <Action secondary onClick={() => go(home + "/settings/audit")}>
        Ver auditoría
      </Action>
    </Panel>
  );
}
