# Rondaluz v2.2.0 — 03/12/2026 (sistema: tem .sql)

App v35 (sw.js). Inclui tudo da 2.1.1 (croqui em quadros). Mudou só o site (`web/site`) e um `.sql` novo,
**só aditivo** (tabela nova `cotas`). api, nginx, CSP e `.env` iguais à 2.1.1 (os scripts do relatório não mudaram:
os hashes da CSP continuam valendo).

## Novidades
- **Cota** no campo (botão 📏 Cota): 2 toques (tocar num poste usa o centro dele). Fica gravada na demanda.
  Medida da trena opcional: com ela aparece "12,40 m"; sem ela, "≈ 12,4 m" (medida do mapa). Arrastar as pontas ajusta.
  Aparece para o líder (mapa e lista "Cotas"), no relatório (tabela Cotas), no **croqui** (linha com traços inclinados nas
  pontas, como no AutoCAD, e a medida ao longo da linha) e no pacote .zip (`cotas.csv`). Funciona sem internet.
- **Estrutura**: ⧉ **Copiar** (toca onde a cópia fica; mesmo formato e tamanho; nome com o número seguinte, Quadra 12 →
  Quadra 13), ✥ **Mover** e **Girar** (1° e 15°, em torno do centro).
- Croqui: a letra do quadro (A, B…) não sai mais cortada quando o quadro encosta na borda.
- Fila do celular: item de tipo que a versão não conhece **fica guardado** (antes era apagado sem enviar). Protege
  voltas de versão futuras.

## Atualizar (o .sql roda LOGO depois do atualizar)
Pelo script, na pasta `Downloads\Flui-Rondaluz\rondaluz` do PC:
```powershell
powershell -ExecutionPolicy Bypass -File .\atualizar-2.2.0.ps1
```
Ou à mão:
```powershell
cd "$env:USERPROFILE\Downloads\Flui-Rondaluz\rondaluz"
scp .\rondaluz-v2.2.0.zip alex.alencar@10.10.30.30:~/
ssh alex.alencar@10.10.30.30
```
```bash
sudo mv ~/rondaluz-v2.2.0.zip /data/pacotes/
cd /data/rondaluz
sudo ./rondaluz.sh backup                                    # cópia "antes da 2.2.0"
sudo unzip -o -q /data/pacotes/rondaluz-v2.2.0.zip -d /data/rondaluz
sudo chmod +x rondaluz.sh scripts/*.sh
cat VERSION                                                  # tem que dar 2.2.0; se não, parar
sudo ./rondaluz.sh atualizar
sudo ./rondaluz.sh sql sql-projeto/03_cotas.sql              # esperado: sim | sim | 4 | sim
sudo ./rondaluz.sh conferir                                  # aparece "Tabela cotas ... 0"
echo "$(date '+%F %R') rondaluz v2.2.0  sql: 03_cotas.sql" | sudo tee -a /data/pacotes/HISTORICO.txt
exit
```
- `.sql` a rodar depois do atualizar: `sql-projeto/03_cotas.sql` (testado: roda 2 vezes sem erro).
- Sem o `.sql`, a primeira cota desenhada para a fila do celular (os pontos de trás esperam). Rodando o `.sql`, a fila
  volta sozinha. Por isso: rodar logo depois do `atualizar`.
- `infra/.env`: sem variáveis novas.
- Celulares/PC: pegam a versão nova sozinhos (sw v35) ao abrir com internet. No PC do líder, Ctrl+F5 se precisar.

## Voltar versão (para a versão anterior instalada: 2.1.1, ou 2.1.0 se a 2.1.1 não foi instalada — ver HISTORICO.txt)
1. **Antes**: pedir aos motoqueiros para abrir o app com internet e conferir que não há nada pendente de envio.
   A 2.1.x não conhece cota: **cota que ainda estiver na fila do celular se perde** na volta (pontos, fotos, rede e
   estruturas não são afetados).
2. No servidor:
```bash
cd /data/rondaluz
sudo ./rondaluz.sh backup
sudo rm -rf web/site api/src sql-projeto                     # não apaga dados/ nem infra/.env
sudo unzip -o -q /data/pacotes/rondaluz-v2.1.1.zip -d /data/rondaluz     # ou v2.1.0
sudo chmod +x rondaluz.sh scripts/*.sh
cat VERSION                                                  # 2.1.1 (ou 2.1.0)
sudo ./rondaluz.sh atualizar
sudo ./rondaluz.sh conferir
echo "$(date '+%F %R') rollback 2.2.0 -> 2.1.1 (motivo)" | sudo tee -a /data/pacotes/HISTORICO.txt
```
3. **Não restaurar o banco**: o `03_cotas.sql` só criou a tabela `cotas`; a 2.1.x não usa e não atrapalha.
   As cotas já gravadas ficam guardadas para quando voltar à 2.2.0.
4. Celulares voltam sozinhos para a v34 (ou v33) ao abrir com internet.
