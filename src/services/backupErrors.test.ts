import { describe, expect, it } from 'vitest';
import { eachRow, refuseBackup } from './backupErrors';

const message = (action: () => void) => {
  try {
    action();
  } catch (cause) {
    return (cause as Error).message;
  }
  return '';
};

describe('recusa de backup', () => {
  it('aponta tabela, id e nome do registro em conferência', () => {
    expect(
      message(() => {
        for (const row of eachRow('tasks', [
          { id: 1, title: 'Ler' },
          { id: 7, title: 'Correr' },
        ]))
          if (row.id === 7) refuseBackup('status de missão inválido.');
      }),
    ).toBe(
      'Backup inválido: status de missão inválido. Onde: missões (tasks), id 7, “Correr”.',
    );
  });

  it('fora de um registro, não inventa lugar, nem depois de uma recusa', () => {
    message(() => {
      for (const row of eachRow('areas', [{ id: 2, nome: 'Casa' }]))
        refuseBackup(`ícone inválido ${row.id}`);
    });
    expect(message(() => refuseBackup('perfil ausente'))).toBe(
      'Backup inválido: perfil ausente.',
    );
  });

  it('um laço dentro de outro devolve o registro de fora', () => {
    expect(
      message(() => {
        for (const outer of eachRow('projects', [{ id: 3, name: 'Casa' }])) {
          for (const inner of eachRow('tasks', [{ id: 9 }])) void inner;
          refuseBackup(`status ${outer.id}`);
        }
      }),
    ).toContain('projetos (projects), id 3, “Casa”');
  });
});
