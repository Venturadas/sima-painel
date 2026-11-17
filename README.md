# Painel SIMA

O painel abre em Chrome ou Edge no computador conectado ao Arduino Uno por USB. Ele lê a porta serial em JavaScript a 9600 baud usando as mensagens que o SIMA.ino já envia.

## Como usar

1. Conecte o Arduino por USB e feche o Monitor Serial da Arduino IDE ou outro programa que estiver usando a porta.
2. Abra o link HTTPS da Vercel no Chrome ou no Edge do computador.
3. Clique em **Conectar Arduino**. Selecione a porta do Uno na janela do navegador. Ela pode aparecer como CH340, USB Serial ou Arduino.
4. Passe pelos sensores e confira a ocupação, as entradas e as saídas. O botão físico do Uno arma e desarma o alarme.

No Linux, a porta precisa estar disponível para o navegador. Se o projeto já tiver o script de permissão USB salvo, execute `bash "$HOME/sima-usb.sh"` com o Uno conectado e tente novamente.

O painel atualiza a leitura enquanto a aba está aberta e o Uno está conectado. O navegador guarda até 1.000 eventos recentes desse endereço. O botão **Exportar CSV** salva esses eventos num arquivo. Cada computador lê a própria conexão USB.

## Publicação pela Vercel

Envie a pasta do projeto a um repositório GitHub, com `vercel.json` na raiz. Na Vercel, use **Add New → Project**, importe esse repositório e clique em **Deploy**. O preset é **Other** e a pasta publicada é `public`. O projeto usa HTML, CSS e JavaScript sem etapa de compilação.

Para abrir uma cópia de desenvolvimento no computador, execute `python3 -m http.server 8000 --bind 127.0.0.1 --directory public` na raiz e abra `http://localhost:8000`.

## Protocolo do Arduino

O Uno envia `SIMA,EVENTO,entradas,saidas,ocupacao,alarme`, com uma linha por leitura. O último campo é 1 para armado ou 0 para desarmado. O painel só lê a porta serial.
